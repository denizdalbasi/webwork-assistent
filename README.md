# WeBWorK Helper – Group 12

## Source Code

All source code for the Chrome extension is located in the `extension/` folder. It is organized into three feature-specific folders—`calculator/`, `leaderboard/`, and `session/`—along with the main extension files that connect these components.

- **`calculator/`** contains the code for the three calculators integrated into the extension: a 2D graphing calculator, a 3D graphing calculator, and a scientific calculator. Keeping each calculator's code separate makes it easier to develop, maintain, and troubleshoot each tool independently.

- **`leaderboard/`** contains the code responsible for tracking user activity and managing the leaderboard. It records information such as the time users spend working on questions, the number of submission attempts, and whether questions are completed correctly. It also handles leaderboard registration, retrieves assignment standings, and communicates with the backend server to synchronize activity data. Activity is temporarily stored locally and periodically uploaded to the server.

- **`session/`** contains the code responsible for managing user sessions and protecting their work. This includes saving answer snapshots, restoring previously saved answers, and handling session timeouts.

- **Main extension files** are located directly inside `extension/`. These files connect the different components and manage the overall extension, including the Chrome toolbar popup, the docked panel within WeBWorK, and communication between the different features.

This structure reflects how responsibilities were divided among team members while keeping the project modular. Each feature has its own dedicated folder, making it easier to locate relevant files, work on individual components, and troubleshoot problems without unnecessarily affecting other parts of the extension. This also makes the project easier for new contributors to understand and maintain.

## Installation

### Requirements

Before installing the extension, make sure you have:

- **Google Chrome:** The browser required to run the extension.
- **Access to the project files:** Available through the group's GitHub repository.
- **A UBC WeBWorK account:** Required to use the extension with course assignments.

The extension uses the team's hosted backend on Render for features such as PDF extraction and the shared leaderboard. Therefore, for normal use, you only need to install Google Chrome; you do not need to install Python, Node.js, or the backend separately.

### 1. Download the Extension

1. Open the group's GitHub repository in your browser.
2. Select the `milestone-4` branch using the branch dropdown near the top of the repository.
3. Click **Code → Download ZIP**.
4. Extract the downloaded ZIP file to a location on your computer.
5. Open the extracted project folder and locate the `extension/` folder. This folder contains the extension's `manifest.json` file and all the files Chrome needs to load it.

### 2. Load the Extension into Chrome

1. Open Google Chrome.
2. Type `chrome://extensions` into the address bar and press **Enter**.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked**.
5. Navigate to the extracted project folder and select the `extension/` folder.
6. Click **Select Folder**. Chrome should now display the extension as **WeBWorK Live Preview** in your extensions list.
7. (Optional) Click the puzzle-piece icon in Chrome's toolbar and select the pin icon beside the extension to keep it visible in the toolbar.

### 3. Open WeBWorK

1. Sign in to your UBC WeBWorK account.
2. Navigate to a course and open an assignment question.
3. If the assignment tab was already open before installing the extension, refresh the page.
4. Click the extension's icon in the Chrome toolbar to access its popup. The docked panel is also available within WeBWorK.

The extension is now ready to use.

### Updating the Extension

When you download a newer version of the project:

1. Replace the old project files with the updated files, keeping the folder structure intact.
2. Open `chrome://extensions` in Chrome.
3. Find **WeBWorK Live Preview** and click **Reload**.
4. Refresh any open WeBWorK assignment tabs.

### Optional: Running a Local Leaderboard Backend

The extension normally communicates with the team's hosted backend on Render. However, developers can run a local backend for testing leaderboard functionality.

To do this, install **Python 3.11** and follow these steps:

1. Open a terminal in the extracted project folder.
2. Install the backend dependencies:

   ```sh
   python -m pip install -r requirements.txt
   ```

3. Start the local backend server:

   ```sh
   python -m uvicorn main:app
   ```

4. Keep the terminal open while testing. The backend will be available locally at `http://127.0.0.1:8000`.

5. Open `extension/leaderboard/background.js` in a code editor and locate the `LEADERBOARD_API` variable near the top of the file.

6. Change its value to:

   ```javascript
   const LEADERBOARD_API = "http://127.0.0.1:8000/leaderboard";
   ```

7. Save the file, return to `chrome://extensions`, and click **Reload** on the extension.
8. Refresh your WeBWorK assignment tab.
9. Open the Leaderboard feature and join using a test nickname.

When finished testing locally, change `LEADERBOARD_API` back to the team's hosted backend address before using the shared leaderboard again. Otherwise, the extension will continue attempting to connect to your local server.

**Note:** Local and hosted leaderboard memberships are separate. A membership created on one server is not automatically recognized by the other.

## Usage

Once installed and enabled, WeBWorK Helper works alongside the existing WeBWorK website. Users can continue completing assignments as usual while accessing additional tools through the Chrome toolbar popup and the docked panel embedded in WeBWorK.

### 1. Opening the Extension

Navigate to a WeBWorK course and open an assignment. The extension provides two ways to access its features:

- **Chrome toolbar popup:** Click the extension's icon in Chrome to open the popup and access its available features and settings.
- **Docked panel:** Use the panel within WeBWorK to access tools directly alongside the assignment. The panel can also be disabled when it is not needed.

### 2. Using the Calculators

The extension provides three integrated calculators:

- **2D Graphing Calculator:** Plot and visualize mathematical functions in two dimensions.
- **3D Graphing Calculator:** Visualize mathematical functions and surfaces in three dimensions.
- **Scientific Calculator:** Perform scientific and mathematical calculations.

Users can select the calculator they need while working on an assignment. Before accessing these tools, users must acknowledge that their course permits their use.

### 3. Saving and Restoring Answers

The session tools help protect users' work while completing assignments.

- **Save Answers Now:** Manually save a snapshot of the answers currently entered on the assignment page.
- **Restore Manual Snapshot:** Restore answers from the previously saved manual snapshot.

These options are available through the docked panel and can be used to preserve work or recover an earlier set of answers.

The extension also includes session protection functionality to help protect users' work when a WeBWorK session is approaching its timeout.

### 4. Viewing the Leaderboard

Users can join the leaderboard through the Chrome toolbar popup. Once enrolled, the extension tracks activity while they work on WeBWorK questions, including:

- Time spent working on questions.
- Number of submission attempts.
- Whether questions are completed correctly.

The collected activity is synchronized with the leaderboard server. Users can then view assignment standings and compare their progress with other participants.

### 5. Automatic Answer Preview

As users enter answers into WeBWorK, the extension automatically displays a mathematical preview of their input. This allows users to check how their expressions will appear and identify potential formatting or syntax issues before submitting an answer.

Overall, WeBWorK Helper adds optional tools for calculations, answer management, progress tracking, and mathematical answer previews without requiring users to change how they normally complete WeBWorK assignments.

## Testing

### Running the Tests

The project uses automated tests to check the functionality of its JavaScript extension code and Python backend.

GitHub Actions automatically runs all 20 tests whenever commits are pushed or a pull request is opened or updated. To view the results:

1. Open the project's GitHub repository.
2. Select the **Actions** tab.
3. Select the **Automated tests** workflow.
4. Open the latest workflow run to view the test results.

To run the same tests locally, install **Python 3.11** and **Node.js 24**. Then open a terminal in the project's root directory and run the following commands separately:

```sh
python -B -m unittest discover -s tests -v
node --test "tests/*.test.cjs"
```

The first command runs the Python backend tests, while the second runs the JavaScript extension tests. Both test suites can run without opening Chrome, signing in to WeBWorK, or starting the backend server.

### Testing Approach

The project contains 20 automated tests:

- **6 Python tests:** Use a temporary SQLite database to test leaderboard enrollment, nickname uniqueness, assignment totals, ranking, duplicate activity uploads, and participant deletion when a user leaves the leaderboard.

- **14 JavaScript tests:** Simulate Chrome, WeBWorK pages, and backend responses to test leaderboard enrollment and activity tracking, study question statistics, live mathematical previews, calculator and graphing controls, answer backups, session expiry, PDF downloads, and practice-mode entry and exit.

These tests focus on individual components and their interactions with simulated environments. They help identify errors without requiring the full extension to be running in a browser.

However, the automated tests do not verify the entire extension in a signed-in Chrome session or test the deployed Render service. They also do not test the backend's actual PDF generation process. For these test, we opted to manually test the feature by interacting it with like a typical user and examine for any bugs. For the PDF download test, a simulated server response is used to check how the extension handles a downloaded PDF.

### Code Coverage

Code coverage measures how much of the source code is exercised when the automated tests run. We report two measurements:

- **Line coverage:** The percentage of executable lines that are run by the tests.
- **Branch coverage:** The percentage of possible decision outcomes that are tested, such as both the true and false outcomes of an `if` statement.

We measured Python coverage using Coverage.py and JavaScript coverage using Istanbul. The overall project totals combine the covered and total counts from both reports. Test files and the bundled KaTeX library are excluded.

| Scope | Line Coverage | Branch Coverage |
|---|---:|---:|
| **Entire Project** | **57.30% (1,233 / 2,152)** | **50.65% (624 / 1,232)** |
| Chrome Extension | 64.77% (1,193 / 1,842) | 52.53% (622 / 1,184) |
| Python Backend | 12.90% (40 / 310) | 4.17% (2 / 48) |

The extension has higher coverage than the backend. The relatively low backend coverage indicates that additional automated tests would be beneficial, particularly for server-side functionality.

## Known Bugs

The following are known issues in the current version of the project.

### 1. PDF Extraction Returns Only Question Titles

**Feature:** PDF Question Reader

**Description:** When a user uploads a textbook PDF, the question extraction process identifies question titles but does not extract the complete question text.

**Expected Behaviour:** Each question should be extracted in full, including its written content and mathematical expressions, and displayed as a separate selectable item.

**Actual Behaviour:** Only question titles are returned. As a result, the generated WeBWorK-style question page does not contain the complete question for the user to view.

**Possible Fix:** Improve the extraction algorithm to identify question boundaries using numbering, spacing, and other formatting cues. The algorithm should capture all content belonging to a question until the next question begins.

### 2. Study Timer Buttons Do Not Work in the Docked Panel

**Feature:** Study Timer

**Description:** The Study Timer's Start and Reset buttons do not respond when accessed through the docked panel inside WeBWorK. Changing the notification setting in the Preview tab can also interfere with the timer.

**Expected Behaviour:** The timer should start, pause, and reset correctly in both the docked panel and the Chrome toolbar popup, regardless of the notification settings.

**Actual Behaviour:** The timer buttons are unresponsive in the docked panel. The timer currently works through the Chrome toolbar popup.

**Possible Fix:** Investigate how the timer is initialized and how its event listeners are registered in the docked panel. Ensure that timer functionality is independent of notification settings and that its state is properly synchronized between the two interfaces.

### 3. Switching Between Local and Hosted Leaderboards Can Expire Membership

**Feature:** Leaderboard

**Description:** When a user switches from a locally hosted leaderboard backend to the team's hosted Render backend, the extension may display the message **"This leaderboard membership has expired."** This occurs because Chrome retains the user's membership information from the local server, which the hosted server does not recognize.

**Expected Behaviour:** Users should be able to switch between the local and hosted leaderboards without encountering an invalid membership.

**Actual Behaviour:** The existing local membership is not recognized by the Render server, preventing the user from accessing the hosted leaderboard.

**Workaround:** Select **Leave and delete stats**, then join the leaderboard again to create a new membership on the hosted server. Statistics previously saved on the local server remain there and are not transferred to Render.

## Contributions Statement

The following summarizes each team member's individual contributions and the work completed collaboratively.

### Fergus — Frontend and Communication

- Developed the general frontend and user interface.
- Implemented the question preview functionality.
- Worked on communication between the client and server.
- Built the frontend interface and its core functionality.

### Chinmay — Practice Mode and Calculators

- Developed practice mode, allowing students to hide answers, attempt questions again, and restore the original page state.
- Integrated Desmos, including an on/off toggle and a first-use acknowledgement.
- Developed the calculator extension.
- Collaborated with Kenn on the answer preview features.

### Deniz — PDF Reader and Question Difficulty

- Developed the PDF question reader, allowing users to upload textbook PDFs, extract questions, and search for solutions.
- Implemented question statistics and difficulty classification.
- Worked on calculating average attempts and time spent per question.
- Developed functionality to categorize questions as easy, medium, or hard.

### Victor — User Data and Leaderboard

- Developed user activity tracking and leaderboard functionality.
- Implemented tracking for submission attempts, solving time, completion status, and ranking rules.
- Worked on client-server communication.
- Developed the automated testing suite for GitHub Actions.

### Kenn — Answer Preview and Session Management

- Developed the automatic answer previewer, including live mathematical previews, syntax-error suggestions, and accept/reject functionality.
- Implemented WeBWorK session timeout protection, including expiry warnings and automatic answer saving.
- Collaborated with Chinmay on the answer preview features.

### Team-Wide Contributions

All team members contributed to the overall planning, design, development, and testing of the project. Shared responsibilities included:

- Brainstorming and evaluating potential project ideas, including WeBWorK improvements, event organization, recycling, AI misconduct, and study spaces.
- Comparing potential features based on feasibility, usefulness, and importance.
- Designing the overall software architecture, including the separation of controllers, views, and models.
- Examining WeBWorK's source code and documentation to understand how the platform works.
- Contributing to backend data collection and analysis.
- Testing the software, identifying bugs, implementing fixes, and making final improvements.

## Acknowledgements

We would like to thank the **WeBWorK Project** for developing and maintaining the platform that our extension is designed to improve. We also thank our course instructors and teaching assistants for their feedback and guidance throughout the project.

We would also like to acknowledge **Desmos** for providing graphing and 3D calculator tools that we integrated into our extension.

During development, we discovered other browser extensions designed to improve the WeBWorK experience, including **WeBWorker**. These projects provided useful context for understanding alternative approaches to extending WeBWorK. We developed our project independently and did not use their source code or designs. We appreciate the work of their creators and recognize their contributions to improving the WeBWorK experience for students.

Finally, we would like to thank all five team members: Fergus, Chinmay, Deniz, Victor, and Kenn, for their individual contributions, collaboration, and effort throughout the development of this project.
