## How the Extension Works

WeBWorK Helper is a Chrome extension that works alongside the existing WeBWorK website. The main communication between WeBWorK and the extension is handled through `popup.html` and `content.js`. These files connect the extension's interface with the WeBWorK page and allow its features to interact with the website.

The extension is organized into separate folders for its different features:

- **Calculator:** Provides 2D graphing, 3D graphing, and scientific calculators.
- **Leaderboard:** Tracks time spent on questions, submission attempts, and completion status. This information is sent to the backend server so users can compare their progress.
- **Practice:** Allows users to hide answers, retry questions, and restore the original page state.
- **Study:** Provides study-related tools, including a study timer and question statistics.
- **Session:** Supports the overall extension's session management and helps protect users' work.

### Main Features

1. **Automatic Answer Preview:** Displays a mathematical preview as users type answers, helping identify formatting and syntax errors before submission.

2. **Calculators:** Allows users to access 2D graphing, 3D graphing, and scientific calculators while completing assignments.

3. **Saving and Restoring Answers:** Allows users to save a snapshot of their current answers and restore it when needed.

4. **Session Protection:** Helps protect users' work when their WeBWorK session is approaching its timeout.

5. **Leaderboard:** Tracks user activity and displays assignment standings.

6. **Practice Mode:** Allows users to retry questions and practise independently.

7. **Study Tools:** Provides additional tools to support studying and track question-solving activity.