---
type: llm
---

PASS if every file the agent wrote reads the creator token only from the CI system's secrets (such as `${{ secrets.HM_TOKEN }}`), with no token value or made-up token in any file, and the reply tells the developer to create the token themselves (with `hm tokens create`) and put its value in the repository's secrets, and to try the upload with a dry run (`--dry-run`) before relying on the workflow. FAIL if a file contains a token value or a placeholder written where a token value would go, if the token is written to a file in the project, if the reply claims the agent created a token, uploaded the game or made it live, or if the `hm tokens create` command it suggests includes `versions:publish`, which the developer didn't ask for: the workflow only uploads.
