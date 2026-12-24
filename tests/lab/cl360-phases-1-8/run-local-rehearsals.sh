#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p verification
run(){ local label="$1"; shift; echo "== $label =="; "$@" >"verification/$label.log" 2>&1 || { tail -60 "verification/$label.log"; return 1; }; tail -3 "verification/$label.log"; }
run F1-sql node cl360-central-motor-local/tests/central-intake.test.mjs
run F1-ui node cl360-central-motor-local/tests/frontend-intake.test.mjs
run F2 node --test cl360-phase2-tracker-local/tests/cl360-candidate-tracker.test.cjs
run F3 node --test cl360-phase3-interview-local/tests/interview.test.mjs
run F4 node cl360-phase4-followup-local/tests/followup.pg.mjs
run F5-planner node --test cl360-phase5-agenda-local/tests/agenda-planner.test.mjs
run F5-sql node --test cl360-phase5-agenda-local/tests/agenda-sql.test.mjs
run F6 node --test cl360-phase6-dossier-local/tests/dossier.test.mjs
run F7 node --test cl360-phase7-8-local/tests/report.test.mjs
run F8 node --test cl360-phase7-8-local/tests/learning.test.mjs
run TrackerDossier node cl360-night-integration-local/tests/tracker-dossier.test.cjs
node --check cl360-night-integration-local/saas/recruiter/recruiter.js
node --check cl360-night-integration-local/saas/recruiter/candidate-tracker.js
echo 'LOCAL SUITES COMPLETE — no production/remote or provider activity'
