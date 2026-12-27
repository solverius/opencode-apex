/** Entry of the call helper bundle (`dist/call-helper.mjs`): stdin and stdout of the process. See daemon/call-helper.ts. */
import { linesOf, runHelper } from "./call-helper.js"

const code = await runHelper({ input: linesOf(process.stdin), write: (text) => void process.stdout.write(text) })
// The audio programs are children: leave no wait on them.
process.exit(code)
