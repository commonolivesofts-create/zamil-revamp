// Stylesheets reused from the main Zamil client (imported, never copied), then the small
// attendance-only layer. First the licensed Command Center theme in its original cascade order
// (formerly 15 <link> tags in index.html); Vite bundles everything into one hashed stylesheet.
import '@zamil/styles/command-center-theme/index.css';
import '@zamil/index.css';
import '@zamil/styles/workspace.css';
import '@zamil/styles/route-states.css';
import '@zamil/components/feedback/PageState.css';
import '@zamil/components/feedback/ContentSkeleton.css';
import '@zamil/styles/security-admin.css';
import '@zamil/styles/security-admin-tables.css';
import '@zamil/styles/hr-recruitment.css';
import '@zamil/styles/hr-insight-report.css';
import '@zamil/styles/report-table.css';
import '@zamil/styles/hr-report-pager.css';
import '@zamil/styles/hr-recruitment-responsive.css';
import './attendance.css';
import './dashboard.css';
