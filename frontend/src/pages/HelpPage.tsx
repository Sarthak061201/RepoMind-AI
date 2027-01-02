import { ArrowUpRight, BookOpen } from 'lucide-react'
import { External } from '../components/Navigation'
import { resources } from '../config/navigation'

const questions = [
  ['What is RepoMind AI?', 'A workspace being built to help developers explore code, trace dependencies and understand the possible impact of changes.'],
  ['What is browser mode?', 'The default mode loads public GitHub metadata directly in your browser without a local server or login.'],
  ['What is local mode?', 'A configuration for a locally run FastAPI service. It currently provides project information and health checks. Larger projects and private inputs are planned.'],
  ['Which GitHub URLs can I check?', 'Use https://github.com/owner/repository or github.com/owner/repository. A www prefix, trailing slash or .git suffix is fine. Use the homepage without file paths, queries or fragments.'],
  ['What does Load Repository do?', 'It checks the URL locally, then requests public details, activity and topics from GitHub. The example only fills the field. Refresh metadata requests a fresh copy.'],
  ['Where does my URL go?', 'Submitting sends the owner and name to GitHub. Up to 20 results stay in dashboard memory for five minutes of reuse. Internal navigation keeps your workspace. Clear the repository or reload the page to discard it. Copy URL saves the address to your clipboard.'],
  ['How do I load a ZIP?', 'Choose Upload ZIP, browse or drop an authorized archive, then select Load ZIP Repository. It stays in your browser. Use up to 50 MiB compressed and expanded, 2,000 files and 512 KiB per eligible source. Encrypted archives, unsafe paths and links are rejected. Switching sources clears this workspace.'],
  ['How do I analyze a whole repository?', 'Load a GitHub tree or local ZIP. Review the estimate and choose Analyze Repository or select a folder. Each uncached GitHub file costs one request. Five known requests are reserved for browsing. Choose Analyze available files for limited coverage or use a local ZIP. Only analyze code you are authorized to access.'],
  ['Can I continue a partial analysis?', 'Cancel Analysis stops retrieval and processing. Continue Analysis keeps measured files for the same snapshot and folder. Attempted bytes still count. Wait for GitHub limits to reset before trying again. Clear Analysis Results starts over without closing tabs.'],
  ['How do I explore the file tree?', 'After loading a repository, select Load File Tree. GitHub returns paths on the default branch. Expand folders or search names, paths and extensions locally. Escape clears the search and restores expanded folders. Symlinks and submodules stay closed. File types are guesses from names.'],
  ['Why are the statistics partial?', 'GitHub can truncate large trees. Browser limits or invalid paths can also omit entries. Counts and known sizes cover only the preview. It shows up to 100 rows per page and caches trees for two minutes. Refresh tree uses the same GitHub request quota as metadata.'],
  ['How do I preview source?', 'Select an eligible file to request its Git blob from GitHub. Only UTF-8 text is shown. Use Back to files on small screens. Copy contents copies the whole file to your clipboard. Check its license before sharing.'],
  ['Why is a file excluded?', 'Names, paths and sizes help filter sensitive files, dependencies, generated outputs and unsupported formats. Unknown sizes, binary content and Git LFS pointers are blocked. Filename checks can miss embedded credentials.'],
  ['Where does source go?', 'Selected files stay in browser memory. Up to 30 files and 10 MiB are cached for five minutes. Each uncached GitHub selection uses one request. ZIP previews read local entries. Clear the repository to discard the cache.'],
  ['How do I use File Explorer?', 'Open File Explorer to keep up to ten tabs. Use arrow keys in the tree and Enter to open a file. Select a breadcrumb to reveal its folder. Drag the divider or focus it and use Left and Right. Enter resets its width.'],
  ['How do I search a file?', 'Focus the viewer and press Ctrl+F or Command+F for literal search. Enter finds the next match and Shift+Enter finds the previous one. Escape closes search. The toolbar also offers Go to line and line wrapping.'],
  ['Why is a file plain text or expired?', 'Large files, long lines and unsupported languages use plain text. Highlighting is for reading only. Expired GitHub tabs require an explicit reload. Only interface preferences persist across browser reloads.'],
  ['Why did a load fail?', 'Check the URL, public access and your connection. GitHub limits requests by network address. Wait until the indicated time before retrying a limited request.'],
  ['How do I calculate source statistics?', 'Load the file tree, open eligible files and choose Analyze Loaded Files in File Explorer or on the dashboard. A local Web Worker measures only cached text. Closing tabs keeps cached files available until expiry or eviction. Cancel Analysis stops the worker. Run Again includes newly loaded files. Clear Analysis Results keeps the workspace.'],
  ['Why can job progress reach 100% with low coverage?', 'Progress includes skipped and failed files. Coverage counts successful files divided by eligible paths in the available tree. A truncated tree can omit files. Non-empty lines include comments. Syntax coverage counts parsed files, including recovered ones, among eligible files with grammar support.'],
  ['How do I inspect syntax?', 'Analyze loaded Python, JavaScript, JSX, TypeScript or TSX files. Choose Inspect in the dashboard or expand Syntax Structure below the editor. Select a node or diagnostic to reveal its range. Expired files require an explicit reload. Other languages keep their statistics.'],
  ['How do I find a definition?', 'Analyze the repository, folder or loaded files and choose Explore Symbols. Search analyzed symbols by name, qualified name, kind or path. Use Outline to filter the active file. Arrow keys move between results and Enter highlights the definition. Reload Source explicitly reopens expired text.'],
  ['Why is a symbol missing?', 'Only analyzed files with supported grammars contribute. Anonymous definitions, computed names, syntax errors and resource limits can leave gaps. Signatures are separate from implementations. Run Again after opening more files.'],
  ['What do syntax errors mean?', 'Tree-sitter may recover from unexpected or missing syntax. The preview shows up to 150 named nodes across eight levels and 20 diagnostics. A clean parse cannot guarantee correctness. Retry a failed grammar load with Run Again.'],
  ['Do I need an AI model?', 'No. Core functionality is independent of AI. Local AI assistance is planned as an optional addition.'],
  ['Where can I follow development?', 'Use the project repository and development roadmap links on this page.'],
]

export default function HelpPage() {
  return <>
    <h1>Help &amp; documentation</h1>
    <p className="intro">Find project resources and learn what the workspace supports today.</p>
    <div className="dashboard-grid help">
      <section><h2>Frequently asked questions</h2>
        <div className="panel rows">
          {questions.map(([question, answer]) => <details key={question}>
            <summary>{question}</summary><p>{answer}</p>
          </details>)}
        </div>
      </section>
      <section><h2>Project resources</h2>
        <div className="panel rows">
          {resources.map(([name, url]) => <External href={url} key={url}>
            <BookOpen size={17} />{name}<ArrowUpRight className="ml-auto" size={16} />
          </External>)}
        </div>
      </section>
    </div>
  </>
}
