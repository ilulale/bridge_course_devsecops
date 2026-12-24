---
title: "Uploading build artifacts"
order: 9
---

# Uploading build artifacts

## What a build artifact is

- A workflow artifact is a file or directory uploaded during a job and stored with the workflow run.
- The artifact is stored by GitHub Actions outside the runner filesystem.
- The runner filesystem is discarded after the job finishes.
- A later job downloads the artifact into its own fresh workspace.
- A person downloads the artifact from the workflow run page in the browser.
- An artifact can contain a report, a built archive, a binary, or other job output.
- An artifact has a name scoped to the workflow run.
- Two uploads in one run must not use the same artifact name.
- A name can include a matrix value such as `test-report-${{ matrix.bun }}` to keep legs separate.
- `retention-days` sets how long the run keeps the artifact.
- Uploaded files are compressed for storage and transport.

## Why artifacts are needed

- Each job begins on a fresh runner with no files from earlier jobs.
- Files written in one job do not exist in another job unless uploaded and downloaded.
- Test reports must survive after the test runner is destroyed.
- A failed test job loses interactive access to the runner when the job ends.
- An uploaded report keeps failure details available for review and download.
- A built image archive must reach the release job without rebuilding the image.
- Passing the same built artifact to release keeps the tested image content.
- Artifacts provide evidence attached to the workflow run and its commit.

## Artifacts compared with caches and release assets

| Storage | Purpose | Lifetime | Typical content |
|---|---|---|---|
| Workflow artifact | Carry job output or reports | Set by `retention-days` | JUnit report, image archive, binary |
| Actions cache | Reuse dependencies or intermediates between runs | Evicted by storage limits and age | Bun package cache |
| GitHub release asset | Publish a durable file with a release | Lifetime of the release | Image archive attached to `build-<run_number>` |
| Workflow log | Show command output and exit codes | Workflow run log retention | Console output from steps |

- A cache is an optimization. The job must still pass without it.
- An artifact is output data. A later job requires it when the workflow passes it explicitly.
- A cache uses a restore key and may restore an older entry.
- An artifact is uploaded and downloaded by name or name pattern.
- A release asset is attached to a GitHub release and published outside the workflow run artifacts.
- A workflow log records commands and exit codes. A log is not a downloadable job output file.
- Artifacts are downloadable by repository users with Actions read access.
- Avoid writing secrets, tokens, or private environment values into artifact files.

## JUnit test reports

- JUnit XML is a standard XML format for test results.
- A report lists test suites, test case names, durations, assertions, and failures.
- The Bun test runner writes JUnit XML with `--reporter=junit`.
- `--reporter-outfile=<path>` sets the report file path and is required with the JUnit reporter.
- The reporter writes one XML file for the whole test run.
- A failing test still writes a failure element and makes `bun test` exit non-zero.
- The XML file contains the failing test name and file location without the console formatting.
- The report file is plain text. Treat it as untrusted content when displaying or parsing it.
- The reporter does not create parent directories. Create the report directory first.

## Upload behavior

- `actions/upload-artifact@v6` uploads files from the runner workspace.
- `name` sets the artifact name shown on the workflow run.
- `path` selects one file, several files, or a directory relative to the workspace.
- `retention-days` sets the artifact lifetime in days.
- `if-no-files-found` controls a missing path. `warn` logs a warning, `error` fails the step, and `ignore` skips the warning.
- The upload step fails when the artifact service rejects the request.
- A matrix job runs the same upload step once per leg.
- Each matrix leg needs a unique artifact name and unique report filename.
- A duplicate artifact name within one workflow run is rejected by the artifact service.
- `if: always()` makes the upload step run after a failed test step.
- `if: always()` also runs after an earlier failure when no report file exists. `if-no-files-found: warn` prevents a second failure for that missing file.

## Download behavior

- `actions/download-artifact@v7` downloads stored artifacts into the new job workspace.
- `name` downloads one artifact by its exact name.
- `pattern` downloads every artifact whose name matches a glob pattern.
- `path` sets the destination directory inside the job workspace.
- `merge-multiple: true` places files from all matching artifacts directly under `path`.
- Without `merge-multiple`, each artifact keeps a directory named after the artifact.
- A download job must declare `needs` so the upload jobs finish before it starts.
- A download step fails when a named artifact does not exist.
- A later verification step can test that downloaded files exist and are non-empty.
- Downloaded files are removed with the runner when the job finishes.
- A release job downloads the image artifact by exact name before loading the image.

## Test report steps in the workflow

- The test job runs the test suite with the JUnit reporter.
- The report path includes `matrix.bun` so each leg writes a different file.
- The upload step uses `if: always()` so a failing test still uploads its report.
- The artifact name includes `matrix.bun` so both legs have distinct artifacts.
- The build job downloads both reports with `pattern: test-report-*`.
- `merge-multiple: true` extracts both files into `test-reports`.
- A verification command checks both report files with `test -s`.
- The build job runs only after both matrix legs succeed.

```yaml
      - name: Run tests
        run: |
          mkdir -p test-results
          bun test --reporter=junit --reporter-outfile="test-results/junit-${{ matrix.bun }}.xml"
      - name: Upload test report
        if: always()
        uses: actions/upload-artifact@v6
        with:
          name: test-report-${{ matrix.bun }}
          path: test-results/junit-${{ matrix.bun }}.xml
          if-no-files-found: warn
          retention-days: 7
```

```yaml
      - name: Download test reports
        uses: actions/download-artifact@v7
        with:
          pattern: test-report-*
          path: test-reports
          merge-multiple: true
      - name: Verify test reports
        run: |
          test -s test-reports/junit-1.4.0.xml
          test -s test-reports/junit-1.4.5.xml
          ls -lh test-reports
```

- The [build artifacts in the CI workflow](/cases/build-artifacts) page walks through these excerpts, the JUnit XML structure, and the image artifact handoff.

## Image artifact handoff

- The build job exports the built Docker image to a gzipped tar archive.
- The build job uploads the archive under the artifact name `lesson-server-image`.
- The release job downloads the same artifact by name.
- The release job loads the archive and pushes the image tags to GHCR.
- The release job attaches the downloaded archive to a GitHub release as a release asset.
- The image is built once and moved by artifact between jobs.
- The release job does not rebuild the image from source.
- The artifact stores the image until its retention period ends.
- The release asset remains attached to the release after the workflow artifact expires.

## Verifying artifacts

- Open the workflow run page and select the Artifacts section.
- Confirm one `test-report-1.4.0` and one `test-report-1.4.5` artifact exist for the run.
- Download one report and confirm it contains the JUnit XML `testsuites` and `testsuite` elements.
- Confirm the JUnit report lists the same number of tests as the test log.
- Open the build job log and confirm the test report verification step lists both files.
- Break a test in `test/unit.test.js` on a feature branch and push the change.
- Confirm the failing matrix leg still uploads a report containing a failure element.
- Confirm the build job does not start after the failing matrix leg.
- Confirm the release job downloads `lesson-server-image` only after the build job passes.
- Confirm the published release carries the image archive as a release asset.
