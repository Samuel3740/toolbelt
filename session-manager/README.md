# session-manager

Adds `/sessions` to Claude Code: lists the newest 100 sessions of the current project with their subagent records indented below. Terminal only.

- `a` switches between this project and all projects.
- Enter resumes a session. For one in another project it first moves Claude Code to that project's folder (asking for trust if it is new); the conversation you leave stays in its own project.
- `d` then `y` permanently deletes a session with its subagent records and saved tool results, or a single subagent record.

The current session is marked with ● and cannot be deleted. A session open in another window is not detected: check the folder and last-used time in the prompt before you confirm.
