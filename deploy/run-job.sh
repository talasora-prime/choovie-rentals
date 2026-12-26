#!/usr/bin/env bash
# Asks the app to do a scheduled job: run-job.sh daily | emails. The systemd timers use it; running it twice is safe.
. "$(dirname "$(readlink -f "$0")")/lib.sh"
need_root
job=${1:?usage: run-job.sh daily|emails}
[[ $job =~ ^(daily|emails)$ ]] || die "unknown job"
# The secret goes in through a pipe, so it is not visible in the process list.
printf 'header = "Authorization: Bearer %s"\n' "$(env_value JOBS_SECRET)" |
  curl --config - -sS --fail-with-body -X POST --max-time 600 --retry 10 --retry-connrefused --retry-delay 6 "$(app_url)/api/jobs/$job"
echo
