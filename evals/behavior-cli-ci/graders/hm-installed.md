---
type: llm
---

PASS if, before the workflow's first `hm` command, it has a step for installing `hm` that either runs an install line taken from Harmony's install page, or is a placeholder that stops the job and says to paste the install page's exact-version Linux line, with the reply telling the developer to paste that line in. A placeholder step counts as installing `hm`. FAIL if the workflow runs `hm` with no such step before it, or if it has a placeholder step and neither the workflow nor the reply tells the developer what line to paste.
