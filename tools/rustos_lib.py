"""Side-effect-light helpers for the RustOS build tool.

Everything in this module is pure (or takes an injected runner) so that it can be
unit tested on any machine, including the CI runner and a Termux phone:

    python3 -m unittest discover -s tools/tests -v

The command line wrapper lives in ``tools/rustos.py``; the rules it enforces are
documented in ``docs/build_tooling.md``.
"""

from __future__ import annotations

import json
import re
import subprocess
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterable, Sequence

IMAGE_NAME = "my_rust_os_desktop.img"
KERNEL_TARGET = "x86_64-unknown-none"
KERNEL_CRATE = "kernel"
WEB_CRATE = "rustos-web"
BUILDER_CRATE = "builder"

# Serial-log markers that mean the boot test failed even if QEMU exited 0.
FAILURE_MARKERS: tuple[str, ...] = (
    "panic",
    "PANIC",
    "triple fault",
    "Exception",
    "EXCEPTION",
    "page fault",
    "allocation error",
    "unhandled",
)

# The kernel prints this from `kernel_main` before touching the framebuffer.
BOOT_MARKER = "[boot]"
# Printed once a NIC driver has MMIO + DMA working. Any driver counts:
# `[net] e1000 up ...`, `[net] rtl8139 up ...` (see kernel/src/hardware/net.rs).
NET_DEVICE_MARKER = "[net] e1000 up"
NET_DEVICE_RE = re.compile(r"\[net\] ([a-z0-9]+) up\b")
# Printed by `net_selftest_task` when the gateway answered a ping.
NET_ONLINE_MARKER = "[net] online"

# Lines that contain a failure marker but are known-benign.
FAILURE_WHITELIST: tuple[str, ...] = (
    "panic = abort",
    "panic-abort",
)


def repo_root() -> Path:
    """Repository root (the parent of the ``tools`` directory)."""
    return Path(__file__).resolve().parent.parent


@dataclass
class CheckResult:
    """Outcome of a single verification step."""

    name: str
    ok: bool
    detail: str = ""

    def as_dict(self) -> dict:
        return {"name": self.name, "ok": self.ok, "detail": self.detail}


@dataclass
class Report:
    """Collects check results and renders the final summary."""

    checks: list[CheckResult] = field(default_factory=list)

    def add(self, result: CheckResult) -> CheckResult:
        self.checks.append(result)
        return result

    @property
    def ok(self) -> bool:
        return all(check.ok for check in self.checks)

    @property
    def failed(self) -> list[CheckResult]:
        return [check for check in self.checks if not check.ok]

    def to_json(self) -> str:
        return json.dumps(
            {
                "ok": self.ok,
                "checks": [check.as_dict() for check in self.checks],
            },
            indent=2,
        )

    def to_markdown(self) -> str:
        lines = ["| check | result | detail |", "| --- | --- | --- |"]
        for check in self.checks:
            status = "PASS" if check.ok else "FAIL"
            detail = check.detail.replace("|", "\\|")
            lines.append(f"| `{check.name}` | {status} | {detail} |")
        return "\n".join(lines)


def human_bytes(size: int) -> str:
    """Format a byte count with a binary unit suffix."""
    if size < 0:
        return f"{size} B"
    units = ("B", "KiB", "MiB", "GiB")
    value = float(size)
    unit = units[0]
    for unit in units:
        if value < 1024 or unit == units[-1]:
            break
        value /= 1024
    if unit == "B":
        return f"{int(value)} B"
    return f"{value:.1f} {unit}"


def parse_workspace_members(cargo_toml: str) -> list[str]:
    """Extract ``members = [...]`` from a workspace manifest."""
    match = re.search(r"members\s*=\s*\[(.*?)\]", cargo_toml, re.S)
    if not match:
        return []
    return re.findall(r'"([^"]+)"', match.group(1))


def parse_release_profile(cargo_toml: str) -> dict[str, str]:
    """Extract ``[profile.release]`` key/value pairs as raw strings."""
    # Section headers may be indented, so allow leading whitespace before the
    # next `[section]` when looking for the end of the block.
    match = re.search(r"\[profile\.release\](.*?)(?:\n\s*\[|\Z)", cargo_toml, re.S)
    if not match:
        return {}
    profile: dict[str, str] = {}
    for line in match.group(1).splitlines():
        line = line.split("#", 1)[0].strip()
        if not line or "=" not in line:
            continue
        key, value = line.split("=", 1)
        profile[key.strip()] = value.strip().strip('"')
    return profile


def scan_log_for_panics(text: str) -> list[str]:
    """Return the log lines that indicate a kernel panic or boot failure."""
    hits: list[str] = []
    for line in text.splitlines():
        if not any(marker in line for marker in FAILURE_MARKERS):
            continue
        if any(benign in line for benign in FAILURE_WHITELIST):
            continue
        hits.append(line.strip())
    return hits


_ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def strip_ansi(text: str) -> str:
    """Remove ANSI escape sequences (colour codes in captured output)."""
    return _ANSI_RE.sub("", text)


def gha_escape(text: str) -> str:
    """Escape a message for a GitHub Actions workflow command."""
    return text.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")


def gha_error(message: str) -> str:
    """Build an `::error::` annotation line from arbitrary captured output."""
    clean = strip_ansi(message).replace("\r", "").strip()
    clean = clean.replace("::error::", "").replace("::warning::", "")
    return "::error::" + gha_escape(clean)


def annotate_lines(text: str, limit: int = 8) -> list[str]:
    """Turn the last `limit` non-empty lines into annotations."""
    lines = [line for line in strip_ansi(text).splitlines() if line.strip()]
    if not lines:
        return [gha_error("(no output was captured)")]
    return [gha_error(line) for line in lines[-limit:]]


def clippy_annotations(text: str, limit: int = 8) -> list[str]:
    """Pick compiler diagnostics out of a clippy/cargo log for annotations."""
    lines = strip_ansi(text).splitlines()
    found: list[str] = []
    for index, line in enumerate(lines):
        if re.match(r"^(error|warning)(\[[^\]]*\])?:", line):
            location = ""
            if index + 1 < len(lines):
                following = lines[index + 1].strip()
                if following.startswith("-->"):
                    location = " @ " + following[3:].strip()
            found.append(gha_error(line + location))
            if len(found) >= limit:
                break
    return found or annotate_lines(text, limit)


def boot_marker_present(text: str) -> bool:
    """True when the kernel actually reached `kernel_main`."""
    return BOOT_MARKER in text


def network_state(text: str) -> str:
    """Classify a serial log: 'online', 'device-only' or 'absent'."""
    if NET_ONLINE_MARKER in text:
        return "online"
    if NET_DEVICE_RE.search(text) or NET_DEVICE_MARKER in text:
        return "device-only"
    return "absent"


def qemu_network_args(net: str) -> list[str]:
    """QEMU arguments for the NIC of a serial boot test.

    ``-net nic,model=...`` on its own creates a NIC **without a peer**: QEMU
    accepts the guest's frames and drops them on the floor, so no reply can
    ever arrive. From inside the kernel that is indistinguishable from a broken
    receiver (TX descriptor done, RX ring untouched) - exactly the bug that
    kept the e1000 driver "offline" while every register looked correct.

    ``-netdev user`` (slirp, 10.0.2.0/24) is therefore mandatory, and it is
    also the backend Limbo on Android uses for its user-mode networking.
    """
    if net == "none":
        return ["-net", "none"]
    return ["-netdev", "user,id=net0", "-device", f"{net},netdev=net0"]


def nic_summary(text: str) -> str:
    """One line about the NIC/IP of a boot log ('' when there is none)."""
    for pattern in (
        r"\[net\] (?:dhcp|ip): .*",
        r"\[net\] [a-z0-9]+ up: .*",
        r"\[net\] unsupported NIC .*",
        r"\[net\] no PCI network controller found",
    ):
        match = re.search(pattern, text)
        if match:
            return match.group(0).strip()
    return ""


def image_magic(image: bytes) -> bool:
    """True when the buffer carries the 0x55AA MBR boot signature."""
    if len(image) < 512:
        return False
    return image[510] == 0x55 and image[511] == 0xAA


def inspect_image(path: Path, read_head: Callable[[Path, int], bytes] | None = None) -> dict:
    """Summarise a disk image without shelling out to external tools."""
    reader = read_head or (lambda p, n: p.read_bytes()[:n])
    if not path.exists():
        return {"exists": False, "path": str(path), "size": 0, "bootable": False}
    size = path.stat().st_size
    head = reader(path, 512)
    return {
        "exists": True,
        "path": str(path),
        "size": size,
        "human_size": human_bytes(size),
        "bootable": image_magic(head),
    }


def markdown_links(text: str) -> list[str]:
    """Extract relative link targets from markdown (ignoring URLs and anchors)."""
    targets: list[str] = []
    for match in re.finditer(r"\[[^\]]*\]\(([^)]+)\)", text):
        target = match.group(1).strip()
        target = target.split("#", 1)[0]
        if not target:
            continue
        if re.match(r"^[a-z]+://", target) or target.startswith("mailto:"):
            continue
        targets.append(target)
    return targets


def check_markdown_links(root: Path, files: Sequence[Path]) -> list[str]:
    """Return a list of broken relative links found in ``files``."""
    problems: list[str] = []
    for path in files:
        try:
            text = path.read_text(encoding="utf-8")
        except OSError as error:  # pragma: no cover - unreadable file
            problems.append(f"{path}: unreadable ({error})")
            continue
        for target in markdown_links(text):
            resolved = (path.parent / target).resolve()
            if not resolved.exists():
                problems.append(f"{path.name}: broken link -> {target}")
    return problems


def profile_consistency(root: Path) -> list[str]:
    """Cross-check documentation claims against the real Cargo profiles."""
    problems: list[str] = []
    manifest = root / "Cargo.toml"
    readme = root / "README.md"
    if not manifest.exists():
        return ["Cargo.toml missing"]
    profile = parse_release_profile(manifest.read_text(encoding="utf-8"))
    codegen_units = profile.get("codegen-units")
    if codegen_units is not None and readme.exists():
        text = readme.read_text(encoding="utf-8")
        claims = re.findall(r"codegen-units\s*=\s*(\d+)", text)
        for claim in claims:
            if claim != codegen_units:
                problems.append(
                    f"README claims codegen-units = {claim} but Cargo.toml says {codegen_units}"
                )
    # A documented `.cargo/config.toml` must actually exist.
    if readme.exists():
        text = readme.read_text(encoding="utf-8")
        if ".cargo/config.toml" in text and not (root / ".cargo" / "config.toml").exists():
            problems.append("README references .cargo/config.toml which does not exist")
    return problems


def count_host_tests(root: Path) -> dict[str, int]:
    """Count the tests that actually exist, straight from the sources.

    ``lib`` is every ``#[test]`` in ``rustos-web/src``, ``contract`` the ones in
    ``rustos-web/tests``, ``python`` every ``def test_`` in ``tools/tests``. The
    numbers are derived, never stored, so documentation claims can be compared
    with reality instead of being copied from the previous release.
    """
    counts = {"lib": 0, "contract": 0, "python": 0}
    web_src = root / "rustos-web" / "src"
    if web_src.is_dir():
        for path in sorted(web_src.glob("*.rs")):
            counts["lib"] += path.read_text(encoding="utf-8").count("#[test]")
    tests_dir = root / "rustos-web" / "tests"
    if tests_dir.is_dir():
        for path in sorted(tests_dir.glob("*.rs")):
            counts["contract"] += path.read_text(encoding="utf-8").count("#[test]")
    python_dir = root / "tools" / "tests"
    if python_dir.is_dir():
        for path in sorted(python_dir.glob("*.py")):
            counts["python"] += len(
                re.findall(r"^\s+def test_", path.read_text(encoding="utf-8"), re.M)
            )
    return counts


def test_count_consistency(root: Path) -> list[str]:
    """Fail when a documented test count no longer matches the sources."""
    counts = count_host_tests(root)
    lib, contract = counts["lib"], counts["contract"]
    total = lib + contract + counts["python"]
    if lib == 0:
        return ["no rustos-web unit tests found - the counter is broken"]
    problems: list[str] = []
    claims = [
        ("README.md", r"unit tested on the host \((\d+) tests\)", lib),
        ("README.md", r"(\d+) unit tests \(", lib),
        ("docs/webcore.md", r"# (\d+) tests, no QEMU", lib),
        ("docs/status_analysis.md", r"(\d+) `rustos-web` lib", lib),
        ("docs/status_analysis.md", r"(\d+) Python tests", counts["python"]),
        ("docs/status_analysis.md", r"(\d+) Python \(", counts["python"]),
        ("docs/build_tooling.md", r"^(\d+) tests cover", counts["python"]),
        ("README.md", r"`tools/tests`: (\d+) tests", counts["python"]),
        (
            "site/index.html",
            r'class="num" data-count="(\d+)" data-suffix="">0</span>'
            r'<span class="lbl">automated tests</span>',
            total,
        ),
        ("site/index.html", r"(\d+) lib · (\d+) contract", None),
    ]
    for name, pattern, expected in claims:
        path = root / name
        if not path.exists():
            continue
        text = path.read_text(encoding="utf-8")
        if expected is None:
            for lib_claim, contract_claim in re.findall(pattern, text):
                if int(lib_claim) != lib:
                    problems.append(f"{name} claims {lib_claim} lib tests but there are {lib}")
                if int(contract_claim) != contract:
                    problems.append(
                        f"{name} claims {contract_claim} contract tests but there are {contract}"
                    )
            continue
        for claim in re.findall(pattern, text):
            if int(claim) != expected:
                problems.append(f"{name} claims {claim} tests but the sources contain {expected}")
    return list(dict.fromkeys(problems))


def check_action_pins(root: Path) -> list[str]:
    """Every remote action in a workflow must be pinned to a full commit SHA.

    A mutable tag (`@v7`, `@master`) means the code that runs with repository
    write permissions can change without a commit in this repository. Pinning is
    only useful if it stays pinned, hence this check.
    """
    problems: list[str] = []
    workflows = root / ".github" / "workflows"
    if not workflows.is_dir():
        return problems
    for path in sorted(workflows.glob("*.yml")):
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            match = re.match(r"\s*(?:- )?uses:\s*([^\s@]+)@(\S+)", line)
            if not match:
                continue
            action, reference = match.group(1), match.group(2)
            if action.startswith("./"):
                continue
            if re.fullmatch(r"[0-9a-f]{40}", reference):
                continue
            problems.append(
                f"{path.name}:{number}: {action}@{reference} is not pinned to a 40-char SHA"
            )
    return problems


def check_doc_index(root: Path) -> list[str]:
    """Every `docs/*.md` must be reachable from the documentation index."""
    docs_dir = root / "docs"
    if not docs_dir.is_dir():
        return []
    index_text = ""
    for candidate in (docs_dir / "README.md", root / "README.md"):
        if candidate.exists():
            index_text += candidate.read_text(encoding="utf-8")
    problems: list[str] = []
    for path in sorted(docs_dir.glob("*.md")):
        if path.name == "README.md":
            continue
        if path.name not in index_text:
            problems.append(f"docs/{path.name} is not linked from the documentation index")
    return problems


def cargo_command(step: str) -> list[list[str]]:
    """Return the cargo invocations for a named build step.

    Kept as data so the CI workflow, the docs and the tests cannot drift apart.
    """
    plans = {
        "fmt": [["cargo", "fmt", "--all", "--", "--check"]],
        "clippy-host": [
            ["cargo", "clippy", "-p", WEB_CRATE, "--all-targets", "--", "-D", "warnings"],
            ["cargo", "clippy", "-p", BUILDER_CRATE, "--all-targets", "--", "-D", "warnings"],
        ],
        "clippy-kernel": [
            [
                "cargo",
                "clippy",
                "-p",
                KERNEL_CRATE,
                "--target",
                KERNEL_TARGET,
                "-Z",
                "build-std=core,alloc,compiler_builtins",
                "--",
                "-D",
                "warnings",
            ]
        ],
        "test": [
            ["cargo", "test", "--workspace", "--exclude", KERNEL_CRATE],
        ],
        "build": [["cargo", "run", "--bin", "builder"]],
    }
    return plans.get(step, [])


def run_command(
    argv: Sequence[str],
    cwd: Path,
    env: dict[str, str] | None = None,
    runner: Callable[..., subprocess.CompletedProcess] = subprocess.run,
    timeout: int | None = None,
) -> tuple[int, str]:
    """Run a command, returning ``(exit_code, combined_output)``.

    A missing executable is reported as exit code 127 instead of raising, so the
    tool can print a helpful hint on a fresh Termux install.
    """
    try:
        completed = runner(
            list(argv),
            cwd=str(cwd),
            env=env,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except FileNotFoundError:
        return 127, f"command not found: {argv[0]}"
    except subprocess.TimeoutExpired:
        return 124, f"timeout after {timeout}s: {' '.join(argv)}"
    output = (completed.stdout or "") + (completed.stderr or "")
    return completed.returncode, output


def tail(text: str, lines: int = 25) -> str:
    """Last ``lines`` lines of ``text`` (used for failure summaries)."""
    parts = text.strip().splitlines()
    if len(parts) <= lines:
        return "\n".join(parts)
    return "\n".join(parts[-lines:])


def summarize_failures(report: Report) -> str:
    """Human readable list of failing checks."""
    if report.ok:
        return "all checks passed"
    return "\n".join(
        f"- {check.name}: {check.detail or 'failed'}" for check in report.failed
    )


def iter_docs(root: Path) -> Iterable[Path]:
    """All markdown files that document the project."""
    candidates = [root / "README.md", root / "SECURITY.md"]
    docs_dir = root / "docs"
    if docs_dir.is_dir():
        candidates.extend(sorted(docs_dir.glob("*.md")))
    agents_dir = root / ".agents"
    if agents_dir.is_dir():
        candidates.extend(sorted(agents_dir.rglob("*.md")))
    return [path for path in candidates if path.exists()]
