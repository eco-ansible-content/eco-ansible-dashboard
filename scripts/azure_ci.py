"""Bounded, read-only tracing of repository-local Azure YAML and shell calls.

This recognizes a small declarative subset. It never evaluates Python/shell or
executes repository code; unsupported expressions remain explicit uncertainty.
"""
import ast
import json
import posixpath
import re
import shlex
import string

import yaml

if __package__:
    from .compatibility import CORE_INSTALL, document, versions
else:
    from compatibility import CORE_INSTALL, document, versions

UNKNOWN = object()
EXPR = re.compile(r"\$\{\{\s*(.*?)\s*\}\}", re.S)
MACRO = re.compile(r"\$\(([\w.]+)\)")


def local_path(value, parent="", relative=False):
    if not isinstance(value, str) or not value or re.search(r"[$@\n\r\\]", value):
        return None
    value = value.lstrip("/") if value.startswith("/") else posixpath.join(posixpath.dirname(parent), value) if relative else value
    value = posixpath.normpath(value)
    return None if value in {".", ".."} or value.startswith("../") or ":" in value else value


def format_value(pattern, *values):
    if not isinstance(pattern, str) or len(pattern) > 4096:
        return UNKNOWN
    try:
        if any(field and not field.isdigit() or spec or conversion
               for _, field, spec, conversion in string.Formatter().parse(pattern)):
            return UNKNOWN
        result = pattern.format(*values)
        return result if len(result) <= 8192 else UNKNOWN
    except (ValueError, IndexError, KeyError):
        return UNKNOWN


def expression(text, context):
    """Interpret only whitelisted Azure template expressions; never use eval."""
    if len(text) > 4096:
        return UNKNOWN
    text = re.sub(r"\b(not|and|or)\s*\(", r"az_\1(", text)
    functions = {
        "format": format_value, "coalesce": lambda *items: next((x for x in items if x is not None and x != ""), None),
        "length": len, "eq": lambda a, b: a == b, "ne": lambda a, b: a != b,
        "az_not": lambda a: not a, "az_and": lambda *a: all(a), "az_or": lambda *a: any(a),
        "replace": lambda a, b, c: str(a).replace(str(b), str(c)),
    }
    try:
        tree = ast.parse(text, mode="eval")
        if sum(1 for _ in ast.walk(tree)) > 128:
            return UNKNOWN
        def visit(node):
            if isinstance(node, ast.Constant) and isinstance(node.value, (str, int, bool, type(None))):
                return node.value
            if isinstance(node, ast.Name):
                return {"true": True, "false": False, "null": None}.get(node.id.lower(), context.get(node.id, UNKNOWN))
            if isinstance(node, ast.Attribute):
                parent = visit(node.value)
                return parent.get(node.attr, None) if isinstance(parent, dict) else UNKNOWN
            if isinstance(node, ast.Subscript):
                parent, key = visit(node.value), visit(node.slice)
                return parent.get(key) if isinstance(parent, dict) else parent[key] if isinstance(parent, list) and isinstance(key, int) and 0 <= key < len(parent) else UNKNOWN
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in functions and not node.keywords:
                args = [visit(arg) for arg in node.args]
                return UNKNOWN if any(arg is UNKNOWN for arg in args) else functions[node.func.id](*args)
            return UNKNOWN
        return visit(tree.body)
    except (SyntaxError, TypeError, ValueError, AttributeError, IndexError):
        return UNKNOWN


def substitute(value, context):
    if not isinstance(value, str):
        return value
    match = EXPR.fullmatch(value.strip())
    if match:
        return expression(match[1], context)
    def replace(match):
        result = expression(match[1], context)
        return match[0] if result is UNKNOWN or isinstance(result, (dict, list)) else str(result)
    value = EXPR.sub(replace, value)
    return MACRO.sub(lambda match: str(context.get("variables", {}).get(match[1], match[0])), value)


class AzureTrace:
    def __init__(self, read):
        self.read = read
        self.hits, self.notes, self.files, self.visited = [], [], set(), set()

    def note(self, text):
        if text not in self.notes:
            self.notes.append(text)

    def load(self, path):
        if len(self.files) >= 80 and path not in self.files:
            self.note("Azure source-file inspection limit reached")
            return None
        self.files.add(path)
        return self.read(path)

    def expand(self, node, context, depth=0):
        if depth > 32:
            self.note("Azure template-expression nesting limit reached")
            return UNKNOWN
        if isinstance(node, str):
            return substitute(node, context)
        if isinstance(node, list):
            result = []
            for item in node[:512]:
                value = self.expand(item, context, depth + 1)
                result.extend(value if isinstance(value, list) else [value] if value is not UNKNOWN else [])
            if len(node) > 512 or len(result) > 512:
                self.note("Azure expanded matrix limit reached")
            return result[:512]
        if not isinstance(node, dict):
            return node
        result = {}
        for key, value in node.items():
            directive = EXPR.fullmatch(str(key).strip())
            if directive:
                each = re.fullmatch(r"each\s+(\w+)\s+in\s+(.+)", directive[1])
                if each:
                    values = expression(each[2], context)
                    if not isinstance(values, list):
                        self.note("An Azure each expression could not be resolved")
                        return UNKNOWN
                    result = []
                    for entry in values[:256]:
                        result.extend(self._items(self.expand(value, {**context, each[1]: entry}, depth + 1)))
                        if len(result) > 512:
                            self.note("Azure expanded matrix limit reached")
                            return result[:512]
                    if len(values) > 256:
                        self.note("Azure expanded matrix limit reached")
                    return result
                if directive[1].startswith("if "):
                    accepted = expression(directive[1][3:], context)
                    if accepted is UNKNOWN:
                        self.note("An Azure compile-time condition could not be resolved")
                        return UNKNOWN
                    return self.expand(value, context, depth + 1) if accepted else []
                self.note("An Azure template directive is unsupported")
                return UNKNOWN
            resolved = substitute(key, context)
            if resolved is UNKNOWN:
                self.note("An Azure property name could not be resolved")
                continue
            result[resolved] = self.expand(value, context, depth + 1)
        return result

    @staticmethod
    def _items(value):
        return [] if value is UNKNOWN else value if isinstance(value, list) else [value]

    def pipeline(self, path, inputs=None, variables=None, chain=(), depth=0):
        if depth > 12 or len(self.visited) >= 512:
            self.note("Azure invocation inspection limit reached")
            return
        key = (path, json.dumps([inputs or {}, variables or {}], sort_keys=True, default=lambda _: "<unresolved>"))
        if key in self.visited:
            return
        self.visited.add(key)
        text = self.load(path)
        if text is None:
            self.note(f"Referenced Azure source unavailable: {path}")
            return
        try:
            data = document(text)
        except yaml.YAMLError:
            self.note(f"Could not parse Azure YAML: {path}")
            return
        declarations = data.get("parameters", [])
        params = {item["name"]: item.get("default", UNKNOWN) for item in declarations
                  if isinstance(item, dict) and "name" in item} if isinstance(declarations, list) else dict(declarations) if isinstance(declarations, dict) else {}
        params.update(inputs or {})
        variables = {"Build.SourcesDirectory": ".", "System.DefaultWorkingDirectory": ".", **(variables or {})}
        context = {"parameters": params, "variables": variables}
        self.yaml_node({key: value for key, value in data.items() if key in {"variables", "stages", "jobs", "steps", "extends"}}, path, context, (*chain, path), depth)

    def yaml_node(self, node, path, context, chain, depth):
        if isinstance(node, str) and EXPR.search(node):
            resolved = substitute(node, context)
            node = resolved if isinstance(resolved, (dict, list)) else UNKNOWN
        if node is UNKNOWN:
            self.note(f"Azure steps or jobs could not be resolved in {path}")
            return
        if isinstance(node, list):
            for item in node:
                self.yaml_node(item, path, context, chain, depth)
            return
        if not isinstance(node, dict) or any(str(node.get(key, "")).strip().lower() == "false" for key in ("condition", "enabled")):
            return
        context = {**context, "variables": dict(context.get("variables", {}))}
        variables = node.get("variables", {})
        entries = variables.items() if isinstance(variables, dict) else [(item.get("name"), item.get("value")) for item in variables if isinstance(item, dict) and "name" in item] if isinstance(variables, list) else []
        for key, value in entries:
            resolved = substitute(value, context)
            if resolved is not UNKNOWN:
                context["variables"][key] = resolved
        if "stage" in node:
            context["variables"]["__azure_stage"] = str(node["stage"])
        if "job" in node:
            context["variables"]["__azure_job"] = str(node["job"])
        # Evaluate each child only after entering its variable scope. Template
        # parameters still need deep expansion before crossing a file boundary.
        fields = {key: value for key, value in node.items() if key != "variables"}
        node = self.expand(fields, context) if any(EXPR.fullmatch(str(key)) for key in fields) else {
            key: value if key in {"stages", "jobs", "steps", "extends"} else self.expand(value, context)
            for key, value in fields.items()}
        if node is UNKNOWN:
            return
        if isinstance(node, list):
            self.yaml_node(node, path, context, chain, depth)
            return
        if not isinstance(node, dict):
            return
        strategy = node.get("strategy", {})
        if isinstance(strategy, dict) and "matrix" in strategy:
            matrix = strategy["matrix"]
            if not isinstance(matrix, dict) or not matrix or len(matrix) > 256:
                self.note(f"Azure job matrix could not be resolved in {path}")
                return
            for row in matrix.values():
                if not isinstance(row, dict):
                    self.note(f"Azure job matrix row could not be resolved in {path}")
                    continue
                self.yaml_node({key: value for key, value in node.items() if key != "strategy"}, path,
                               {**context, "variables": {**context["variables"], **row}}, chain, depth)
            return
        if "template" in node:
            target = local_path(node["template"], path, relative=True)
            if not target:
                self.note(f"Azure template reference could not be resolved locally in {path}")
                return
            inputs = node.get("parameters", {})
            self.pipeline(target, inputs if isinstance(inputs, dict) else {}, context["variables"], chain, depth + 1)
            return
        commands = [node[key] for key in ("bash", "script", "pwsh", "powershell") if isinstance(node.get(key), str)]
        if any(key in node and not isinstance(node[key], str) for key in ("bash", "script", "pwsh", "powershell")):
            self.note(f"An Azure command could not be resolved in {path}")
        task = str(node.get("task", "")).lower()
        inputs = node.get("inputs", {})
        for task_name, kind in (("sonarcloudprepare@", "sonar_prepare"), ("sonarcloudanalyze@", "sonar_analyze"), ("sonarcloudpublish@", "sonar_publish")):
            if task.startswith(task_name):
                if re.fullmatch(re.escape(task_name) + r"\d+", task):
                    self.hit(kind, task, path, chain, context["variables"], task)
                else:
                    self.note(f"Azure SonarCloud task version could not be resolved in {path}")
        if isinstance(inputs, dict) and task.startswith(("bash@", "powershell@", "shellscript@")):
            if isinstance(inputs.get("script"), str):
                commands.append(inputs["script"])
            target = inputs.get("filePath") or inputs.get("scriptPath")
            if target:
                commands.append(str(target) + " " + str(inputs.get("arguments", "")))
        environment = {**context["variables"], **(node.get("env", {}) if isinstance(node.get("env"), dict) else {})}
        working = node.get("workingDirectory", inputs.get("workingDirectory", ".") if isinstance(inputs, dict) else ".")
        cwd = "" if isinstance(working, str) and working in {".", ""} else local_path(working)
        if cwd is None:
            self.note(f"Azure working directory could not be resolved in {path}")
        else:
            for command in commands:
                self.shell(command, [], environment, path, chain, depth + 1, inline=True, cwd=cwd)
        for key in ("stages", "jobs", "steps", "extends"):
            self.yaml_node(node.get(key), path, context, chain, depth)

    def hit(self, kind, mode, path, chain, variables, command):
        found = {version for key in ("ANSIBLE_CORE_VERSION", "ANSIBLE_VERSION", "ansible_version", "ansible_core_version")
                 for version in versions(variables.get(key))}
        item = {"kind": kind, "mode": mode, "path": path, "chain": list(chain),
                "versions": sorted(found), "command": command,
                "scope": (chain[0], variables.get("__azure_stage", ""), variables.get("__azure_job", ""))}
        if item not in self.hits:
            self.hits.append(item)

    def shell(self, text, args, variables, path, chain, depth, inline=False, cwd=""):
        if depth > 16:
            self.note("Azure script-call nesting limit reached")
            return
        key = ("shell", path, tuple(args), json.dumps(variables, sort_keys=True, default=lambda _: "<unresolved>"), cwd, inline)
        if not inline and key in self.visited:
            return
        if len(self.visited) >= 512:
            self.note("Azure invocation inspection limit reached")
            return
        if not inline:
            self.visited.add(key)
        values = {**variables, **{str(index + 1): value for index, value in enumerate(args)}, "0": path}
        guards, functions = [], {}
        lines = re.sub(r"\\\n", " ", text).splitlines()
        collecting, body, braces, heredoc = None, [], 0, None
        join_supported = False
        def shell_value(value):
            value = value.strip().strip('"').strip("'")
            value = re.sub(r'\$\(dirname\s+["\']?\$0["\']?\)', posixpath.dirname(path), value)
            joined = re.fullmatch(r'\$\(join / "\$\{(\w+)\[@\]:(\d+)\}"\)', value)
            if joined and join_supported and isinstance(values.get(joined[1]), list):
                return "/".join(values[joined[1]][int(joined[2]):])
            def replace(match):
                name, index = match[1] or match[3], match[2]
                current = values.get(name, UNKNOWN)
                if index is not None:
                    current = current[int(index)] if isinstance(current, list) and int(index) < len(current) else UNKNOWN
                return str(current) if current is not UNKNOWN and not isinstance(current, (dict, list)) else match[0]
            return re.sub(r'\$\{([\w]+)(?:\[(\d+)\])?\}|\$([\w]+)', replace, value)
        for line in lines:
            stripped = line.strip()
            if heredoc:
                if stripped == heredoc:
                    heredoc = None
                continue
            if not stripped or stripped.startswith("#"):
                continue
            if collecting:
                body.append(line)
                braces += line.count("{") - line.count("}")
                if "}" == stripped and braces <= 0:
                    functions[collecting] = "\n".join(body[:-1])
                    if collecting == "join":
                        join_supported = 'local IFS="$1"' in functions[collecting] and 'echo "$*"' in functions[collecting]
                    collecting, body = None, []
                continue
            function = re.match(r"(?:function\s+(\w+)|([\w]+)\s*\(\s*\))\s*(\{)?$", stripped)
            if function:
                if False not in guards:
                    collecting, braces = function[1] or function[2], 1 if function[3] else 0
                continue
            if re.match(r"if\s", stripped):
                condition = stripped[3:].split(";", 1)[0].strip()
                guards.append(False if condition in {"false", "[ false ]", "[[ false ]]"} else None)
                continue
            if stripped == "else":
                if guards:
                    guards[-1] = not guards[-1] if guards[-1] is not None else None
                continue
            if stripped.startswith("elif "):
                if guards:
                    guards[-1] = None
                continue
            if stripped == "fi":
                if guards:
                    guards.pop()
                continue
            if False in guards:
                continue
            literal = re.search(r'''(?<!<)<<-?\s*["']?([A-Za-z_]\w*)["']?(?!<)''', stripped)
            if literal:
                heredoc = literal[1]
                self.note(f"Shell heredoc content was not analyzed as commands in {path}")
                continue
            array = re.search(r"IFS=['\"]([^'\"]+)['\"]\s+read\s+-\w*a\s+(\w+)\s+<<<\s+(.+)", stripped)
            if array:
                value = shell_value(array[3])
                values[array[2]] = re.split("[" + re.escape(array[1]) + "]", value) if not re.search(r"\$", value) else UNKNOWN
                continue
            assignment = re.fullmatch(r"(?:export\s+)?([\w]+)=(.*)", stripped)
            if assignment:
                values[assignment[1]] = shell_value(assignment[2]) if not guards else UNKNOWN
                continue
            try:
                lexer = shlex.shlex(stripped, posix=True, punctuation_chars=";&|")
                lexer.whitespace_split = True
                lexer.commenters = "#"
                tokens = [shell_value(token) for token in lexer]
            except ValueError:
                self.note(f"Shell syntax could not be resolved in {path}")
                continue
            segments, segment, previous, operator = [], [], None, None
            for token in [*tokens, ";"]:
                if token in {";", "&&", "||", "|", "&"}:
                    if segment:
                        # Statically false/true short-circuit commands are not
                        # evidence for the branch that cannot be invoked.
                        skipped = previous == "false" and operator == "&&" or previous == "true" and operator == "||"
                        if not skipped:
                            segments.append(segment)
                        previous = previous if skipped else segment[0]
                    segment = []
                    operator = token
                else:
                    segment.append(token)
            for command in segments:
                if command[0] == "cd":
                    target = local_path(posixpath.join(cwd, command[1])) if len(command) == 2 else None
                    if target is None:
                        self.note(f"Azure script working directory could not be resolved in {path}")
                        return
                    cwd = "" if target == "." else target
                    continue
                if command[0] in {"bash", "sh", "source", "."} and len(command) > 1:
                    command = command[1:]
                if any(flag in command for flag in ("--help", "-h", "--version", "--list-tests", "--list-targets")):
                    continue
                # Only an actual install command binds Core versions; prose,
                # comments and echoed installation examples are not evidence.
                if (command[0] in {"pip", "pip3"} and len(command) > 1 and command[1] == "install"
                        or re.fullmatch(r"python[\d.]*", command[0]) and command[1:4] == ["-m", "pip", "install"]):
                    installed = {version for value in CORE_INSTALL.findall(" ".join(command)) for version in versions(value)}
                    if len(installed) == 1:
                        values["ANSIBLE_CORE_VERSION"] = next(iter(installed))
                test = len(command) >= 2 and command[0] in {"ansible-test", "make"} and command[1] in {"units", "integration", "windows-integration", "network-integration", "sanity"}
                changelog = len(command) >= 2 and (command[:2] == ["antsibull-changelog", "lint"] or command[0] == "make" and command[1] in {"changelog-check", "changelog-lint"})
                if test or changelog:
                    mode = command[1]
                    self.hit("changelog" if changelog else mode if mode in {"units", "sanity"} else "integration",
                             mode, path, chain, values, command[0] + " " + mode)
                    continue
                kind = None
                if command[0] == "ansible-lint":
                    kind = "ansible_lint"
                elif command[:3] == ["ansible-galaxy", "collection", "build"]:
                    kind = "collection_build"
                elif command[0] == "galaxy-importer" or (re.fullmatch(r"python[\d.]*", command[0]) and command[1:3] == ["-m", "galaxy_importer"]):
                    kind = "collection_import"
                elif command[:2] == ["antsibull-docs", "lint-collection-docs"] and "--plugin-docs" in command:
                    kind = "docs_lint"
                if kind:
                    self.hit(kind, kind, path, chain, values, " ".join(command))
                    continue
                target = local_path(posixpath.join(cwd, command[0]))
                if target and target.endswith((".sh", ".ps1")):
                    called = self.load(target)
                    if called is None:
                        self.note(f"Referenced Azure script unavailable: {target}")
                        continue
                    self.shell(called, command[1:], values, target, (*chain, target), depth + 1, cwd=cwd)
                elif command[0] in functions:
                    self.shell(functions[command[0]], command[1:], values, path, chain, depth + 1, inline=True, cwd=cwd)
                elif (re.fullmatch(r"python[\d.]*", command[0]) and len(command) > 1 and
                      (command[1].endswith(".py") or command[1] == "-m" and command[2:3] != ["pip"])) or command[0] in {"tox", "nox", "sonar-scanner"}:
                    self.note(f"Azure CI entry point requires manual inspection in {path}: {command[0]}")
                elif "$" in command[0]:
                    self.note(f"Azure script dispatch could not be resolved in {path}")
