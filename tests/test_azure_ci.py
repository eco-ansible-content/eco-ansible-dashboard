"""Regression fixtures modeled on microsoft.scvmm's supplied CI invocation chain."""
import unittest

from scripts.azure_ci import AzureTrace, UNKNOWN, expression, local_path


def trace(files, root="azure-pipelines.yml"):
    reads = []
    def read(path):
        reads.append(path)
        return files.get(path)
    result = AzureTrace(read)
    result.pipeline(root)
    return result, reads


def windows_files():
    # Minimized from a81e77ad5c63ebab974b1e3cd68b336d784d6464;
    # retain the template parameters, shell array, and computed dispatch.
    return {
        "azure-pipelines.yml": """variables:
  entryPoint: ci/entry-point.sh
jobs:
- template: ci/matrix.yml
  parameters:
    testFormat: devel/windows/{0}/1
    targets: [{name: Server 2022, test: 2022/psrp/https}]
""",
        "ci/matrix.yml": """parameters:
- {name: targets, type: object}
- {name: groups, type: object, default: []}
- {name: testFormat, default: '{0}'}
jobs:
- template: test.yml
  parameters:
    jobs:
    - ${{ if eq(length(parameters.groups), 0) }}:
      - ${{ each target in parameters.targets }}:
        - test: ${{ format(parameters.testFormat, coalesce(target.test, target.name)) }}
""",
        "ci/test.yml": """parameters:
- {name: jobs, type: object}
jobs:
- ${{ each job in parameters.jobs }}:
  - job: test_${{ replace(job.test, '/', '_') }}
    steps:
    - bash: ci/run-tests.sh "$(entryPoint)" "${{ job.test }}"
""",
        "ci/run-tests.sh": """entry_point="$1"
test="$2"
"${entry_point}" "${test}" 2>&1 | tee results.log
""",
        "ci/entry-point.sh": """IFS='/:' read -ra args <<< "$1"
ansible_version="${args[0]}"
script="${args[1]}"
function join {
  local IFS="$1";
  shift;
  echo "$*";
}
test="$(join / "${args[@]:1}")"
"ci/${script}.sh" "${test}"
""",
        "ci/windows.sh": "ansible-test windows-integration --target remote:windows/2022",
    }


class AzureTraceTests(unittest.TestCase):
    def test_parameterized_template_and_computed_script_chain(self):
        result, _ = trace(windows_files())
        self.assertEqual(result.notes, [])
        self.assertEqual(len(result.hits), 1)
        self.assertEqual(result.hits[0]["mode"], "windows-integration")
        self.assertEqual(result.hits[0]["chain"], ["azure-pipelines.yml", "ci/matrix.yml", "ci/test.yml", "ci/run-tests.sh", "ci/entry-point.sh", "ci/windows.sh"])

    def test_unreferenced_script_comments_and_echoes_do_not_count(self):
        result, reads = trace({"azure-pipelines.yml": """steps:
- bash: |
    # ansible-test integration
    echo 'ansible-test windows-integration'
""", "unused.sh": "ansible-test windows-integration"})
        self.assertEqual(result.hits, [])
        self.assertNotIn("unused.sh", reads)

    def test_unknown_dispatch_is_unverified_and_does_not_guess_script(self):
        result, reads = trace({"azure-pipelines.yml": 'steps: [{bash: \'"ci/${RUNTIME_SCRIPT}.sh"\'}]', "ci/windows.sh": "ansible-test windows-integration"})
        self.assertEqual(result.hits, [])
        self.assertTrue(any("dispatch" in item for item in result.notes))
        self.assertNotIn("ci/windows.sh", reads)

    def test_compile_time_and_literal_disabled_steps_do_not_count(self):
        result, _ = trace({"azure-pipelines.yml": """steps:
- ${{ if false }}:
  - bash: ansible-test integration
- condition: false
  bash: ansible-test windows-integration
- bash: |
    if false; then
      ansible-test integration
    fi
    false && ansible-test integration
    true || ansible-test integration
"""})
        self.assertEqual(result.hits, [])

    def test_unsupported_condition_does_not_claim_positive_evidence(self):
        result, _ = trace({"azure-pipelines.yml": "steps:\n- ${{ if mystery(parameters.value) }}:\n  - bash: ansible-test integration"})
        self.assertEqual(result.hits, [])
        self.assertTrue(result.notes)

    def test_function_body_must_be_invoked(self):
        script = "function tests {\nansible-test integration\n}\n"
        result, _ = trace({"azure-pipelines.yml": "steps: [{bash: ci/test.sh}]", "ci/test.sh": script})
        self.assertEqual(result.hits, [])
        result, _ = trace({"azure-pipelines.yml": "steps: [{bash: ci/test.sh}]", "ci/test.sh": script + "tests\n"})
        self.assertEqual(result.hits[0]["kind"], "integration")

    def test_same_template_can_have_different_scoped_variables(self):
        result, _ = trace({"azure-pipelines.yml": """jobs:
- variables: {ANSIBLE_CORE_VERSION: '2.18'}
  steps: [{template: units.yml}]
- variables: {ANSIBLE_CORE_VERSION: '2.20'}
  steps: [{template: units.yml}]
""", "units.yml": "steps: [{bash: ansible-test units}]"})
        self.assertEqual({version for hit in result.hits for version in hit["versions"]}, {"2.18", "2.20"})

    def test_external_template_and_parent_traversal_are_not_read(self):
        for target in ("test.yml@private", "../../private.yml"):
            result, reads = trace({"azure-pipelines.yml": f"jobs: [{{template: '{target}'}}]"})
            self.assertEqual(reads, ["azure-pipelines.yml"])
            self.assertTrue(result.notes)

    def test_cycles_and_runtime_expressions_are_bounded(self):
        result, reads = trace({"azure-pipelines.yml": "jobs: [{template: azure-pipelines.yml}]"})
        self.assertEqual(len(reads), 2)  # the default variables add one context
        self.assertEqual(result.hits, [])
        self.assertIs(expression("__import__('os').system('false')", {}), UNKNOWN)
        self.assertIs(expression("parameters.__class__.__base__", {"parameters": {}}), UNKNOWN)
        self.assertIsNone(local_path("../../../outside.sh"))

    def test_task_file_path_and_root_relative_template(self):
        result, _ = trace({"azure-pipelines.yml": "jobs: [{template: /ci/test.yml}]", "ci/test.yml": "steps: [{task: Bash@3, inputs: {filePath: ci/run.sh}}]", "ci/run.sh": "make integration"})
        self.assertEqual(result.hits[0]["command"], "make integration")

    def test_working_directory_and_step_environment_are_respected(self):
        result, reads = trace({"azure-pipelines.yml": "steps: [{bash: ./units.sh, workingDirectory: ci, env: {ANSIBLE_CORE_VERSION: '2.20'}}]", "ci/units.sh": "ansible-test units"})
        self.assertIn("ci/units.sh", reads)
        self.assertEqual(result.hits[0]["versions"], ["2.20"])
        result, _ = trace({"azure-pipelines.yml": "steps: [{bash: ci/test.sh}]", "ci/test.sh": "cd other\n./tests.sh", "tests.sh": "ansible-test integration"})
        self.assertEqual(result.hits, [])
        self.assertTrue(result.notes)

    def test_unresolved_command_or_step_list_remains_unverified(self):
        for steps in ("[{bash: '${{ parameters.command }}'}]", "'${{ parameters.steps }}'"):
            result, _ = trace({"azure-pipelines.yml": "steps: " + steps})
            self.assertEqual(result.hits, [])
            self.assertTrue(result.notes)

    def test_heredoc_text_and_false_branch_functions_are_not_invocations(self):
        result, _ = trace({"azure-pipelines.yml": "steps: [{bash: ci/test.sh}]", "ci/test.sh": """cat <<'EXAMPLE'
ansible-test windows-integration
EXAMPLE
if false; then
  function tests {
    ansible-test integration
  }
fi
tests
"""})
        self.assertEqual(result.hits, [])

    def test_information_only_commands_do_not_establish_checks(self):
        result, _ = trace({"azure-pipelines.yml": """steps:
- bash: |
    ansible-test units --help
    ansible-test sanity --list-tests
    ansible-lint --version
    ansible-galaxy collection build --help
    antsibull-docs lint-collection-docs --plugin-docs --help
"""})
        self.assertEqual(result.hits, [])

    def test_inline_core_install_is_bound_only_to_later_tests(self):
        result, _ = trace({"azure-pipelines.yml": """steps:
- bash: |
    echo 'pip install ansible-core==2.16'
    python -m pip install ansible-core==2.20.1
    ansible-test units
"""})
        self.assertEqual(result.hits[0]["versions"], ["2.20.1"])

    def test_opaque_python_or_scanner_entry_points_remain_unverified(self):
        for command in ("python ci/checks.py", "python -m ci.tests", "tox -e units", "sonar-scanner"):
            result, _ = trace({"azure-pipelines.yml": "steps: [{bash: '" + command + "'}]"})
            self.assertTrue(result.notes)
            self.assertEqual(result.hits, [])


if __name__ == "__main__":
    unittest.main()
