---
title: "Build artifacts in the CI workflow"
order: 10
back: /lessons/uploading-build-artifacts
---

# Build artifacts in the CI workflow

- A workflow artifact is a file or directory uploaded while a job runs and stored with the workflow run.
- A runner filesystem is discarded after the job finishes. Files needed by another job or a person after the run must be uploaded as an artifact.
- An artifact download places stored files into a later job workspace or a local download directory.
- A job uploads named paths from its workspace. A second job downloads them by artifact name or pattern.
- An artifact is temporary workflow storage. The workflow file sets `retention-days`.
- An artifact does not replace a cache. A cache restores dependencies or build intermediates as an optimization. An artifact carries a job output or report.
- A GitHub release asset is a published release attachment. The release job copies the image artifact into a durable release asset.
- Secrets must not be written into artifact files because artifacts are downloadable by repository users with Actions read access.

## Test report concept

- JUnit XML is a machine-readable test report format with suites, test case names, assertion counts, failures, and timing.
- The Bun test runner writes JUnit XML when given `--reporter=junit` and `--reporter-outfile=<path>`.
- The report file contains the full test suite result for one matrix leg.
- Uploading the report preserves failure detail after the failing runner is gone.
- A report artifact is useful when a test job fails before the logs are easy to inspect.
- Each matrix leg needs a unique artifact name and unique report filename so two legs do not collide.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="bun test" tests="32" assertions="137" failures="0" skipped="0" time="3.86">
  <testsuite name="test/unit.test.js" file="test/unit.test.js" tests="4" assertions="7" failures="0" skipped="0">
    <testcase name="splitFrontmatter parses YAML metadata and returns only the body" file="test/unit.test.js" line="11" assertions="2" />
  </testsuite>
</testsuites>
```

- The root `testsuites` element reports totals for the whole run.
- A `testsuite` groups test cases from one test file.
- A `testcase` names one test and its file and line.
- A failing test case appears in the report with a `failure` element and message.
- The report is XML text. Treat it as untrusted content when parsing or rendering.

## Test report upload excerpt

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

- This excerpt is from the `test` job in `.github/workflows/ci.yml`.
- `mkdir -p test-results` creates the report directory before the test runner writes the file.
- `--reporter=junit` changes test output to JUnit XML.
- `--reporter-outfile="test-results/junit-${{ matrix.bun }}.xml"` writes one report per matrix leg.
- The filename includes `matrix.bun`, so `junit-1.4.0.xml` and `junit-1.4.5.xml` do not overwrite each other.
- The upload step runs after the test step and still runs when tests fail because `if: always()` is set.
- `name: test-report-${{ matrix.bun }}` creates one artifact name per matrix leg.
- `path` points at the report file inside the runner workspace.
- `if-no-files-found: warn` avoids a second failure when an earlier step failed before producing a report.
- `retention-days: 7` stores the artifact for seven days.
- A failed test step still writes the JUnit file before returning non-zero, so the report artifact contains the failure detail.
- A failed install or lint step skips the test command and creates no report file. The upload step warns and does not fail the job again.

## Test report download excerpt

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

- This excerpt is from the `build` job in `.github/workflows/ci.yml`.
- `needs: test` makes the build job wait for every matrix leg to succeed.
- `pattern: test-report-*` downloads every artifact whose name starts with `test-report-`.
- `path: test-reports` extracts the downloaded files into that directory in the new runner workspace.
- `merge-multiple: true` removes the artifact name directories and places both uniquely named files in one directory.
- `test -s` fails when a report file is missing or empty.
- `ls -lh` lists both downloaded report files in the job log.
- The build job then builds the image once after verifying both reports exist.
- A missing report fails the verification step before the image build.

## Image artifact handoff excerpt

```yaml
      - name: Export image artifact
        run: docker save lesson-server:ci | gzip > "lesson-server-${GITHUB_SHA}.tar.gz"
      - name: Upload image artifact
        uses: actions/upload-artifact@v6
        with:
          name: lesson-server-image
          path: lesson-server-${{ github.sha }}.tar.gz
          retention-days: 7
```

- The `build` job exports the Docker image to a gzipped tar archive and uploads it as `lesson-server-image`.
- The `release` job downloads the same artifact by name `lesson-server-image`.
- The release job loads the archive with `docker load` and pushes its tags to GHCR.
- The release job then attaches the archive to a GitHub release as a durable release asset.
- The artifact moves the exact built image from the build runner to the release runner.
- The artifact does not rebuild the image. The release job pushes the same image content.
- The artifact is deleted after its retention period. The release asset remains with the release.
