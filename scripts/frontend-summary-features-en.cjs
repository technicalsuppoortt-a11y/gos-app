module.exports=function(pages,clients,admins,table,code){
const features={
'01':'Choose new or existing business; set market, language, currency and timezone; connect assets and save setup progress.',
'02':'View agents by department; filter by status; see live tasks and availability; open an agent or assign work.',
'03':'View skills, tools, current and past tasks, outputs and usage; manage permitted settings and delegation.',
'04':'Search and filter AI tasks by status, agent and date; see progress, blockers and recent activity.',
'05':'Enter a goal and inputs; select linked assets; review the plan, required agents, estimated cost and spending cap.',
'06':'Track steps and handoffs; view outputs, cost and activity; see blockers; cancel or resume when permitted.',
'07':'List pending and past approval requests; filter by action or status; highlight requests needing a decision.',
'08':'Preview the exact action, content, audience, cost and timing; approve, reject or request changes.',
'09':'Search outputs by type, task and review status; preview reports, copy and media; open the linked original tool.',
'10':'Preview an output and its versions, sources and task; comment, download, edit or approve when allowed.',
'11':'Browse agents and department packages; compare capabilities and prices; see installed and available packages.',
'12':'Review skills, limits, dependencies and price; check missing connections or credits; confirm activation or purchase.',
'13':'Set business goals; review proposed plans, milestones and results; approve or request changes to the next steps.',
'14':'See used, reserved and available budget; break down AI and service costs by task or agent; configure limits and alerts.',
'15':'Define allowed actions, approval rules and spending limits per agent; manage delegation and stop new execution.',
'16':'Review permitted customers and their agent packages, entitlements and limits; manage activation within Admin scope.',
'17':'List platform agent definitions and versions; filter draft, approved or disabled items; open a definition.',
'18':'Edit agent role, skills, allowed tools and defaults; review versions and test before approving a release.',
'19':'Monitor runs, queues, errors and provider health; inspect audit trails and cost alerts; take authorized recovery actions.'};
const groups={
'01':'Settings > Business > Set up business (action)',
'02':'AI Office','03':'AI Office > Agent details',
'04':'AI Tasks','05':'AI Tasks > Create task (button)','06':'AI Tasks > Task details',
'07':'Approvals','08':'Approvals > Request details',
'09':'AI Outputs','10':'AI Outputs > Output details',
'11':'Agent Store','12':'Agent Store > Package details',
'13':'Business Manager','14':'Existing Billing > Usage & Budget (new subitem)',
'15':'Existing Settings > AI Permissions (new subitem)',
'16':'Agent Entitlements','17':'Agent Definitions','18':'Agent Definitions > Definition details','19':'AI Operations'};
const rows=[
['USER','AI Office','02, 03','New link; agent cards open details.'],
['USER','AI Tasks','04, 05, 06','New link; list opens create / detail pages.'],
['USER','Approvals','07, 08','New link; requests open detail pages.'],
['USER','AI Outputs','09, 10','New link; outputs open preview pages.'],
['USER','Agent Store','11, 12','New link; packages open details.'],
['USER','Business Manager','13','New link for business goals and plans.'],
['USER','Billing > Usage & Budget','14','New subitem inside the existing billing area.'],
['USER','Settings > AI Permissions','15','New subitem inside existing Settings.'],
['USER','Settings > Business > Set up','01','Action inside Business settings; no standalone sidebar link.'],
['Admin','Agent Entitlements','16','New link in Admin sidebar only.'],
['Super Admin','Agent Definitions','17, 18','New link; definitions open details.'],
['Super Admin','AI Operations','19','New link for platform operations.']];
const nav=`<div class="label">01 / SIDEBAR & OWNERSHIP</div><h1>19 pages, grouped into clear navigation</h1><p class="intro">15 USER pages + 1 Admin page + 3 Super Admin pages.<br>All new routes and sidebar additions below are proposed, not implemented.</p>${table(['Workspace','Sidebar destination / entry point','Page IDs','Navigation behavior'],rows,'navmap')}<div class="note"><b>New primary sidebar links:</b> 6 for USER, 1 for Admin and 2 for Super Admin. USER also gets 2 subitems in existing areas and 1 setup action. Detail, create and preview pages share their parent sidebar entry; 19 pages do not mean 19 sidebar links.</div><h2>Ownership and navigation rules</h2><p class="footnote">The USER dashboard remains <code>/dashboard</code>; Admin uses <code>/admin/dashboard</code>; Super Admin uses <code>/super-admin</code>. Product buyers use <code>/portal</code> and do not get these business-management screens.</p><p class="footnote">Place the six USER links under an “AI Workforce” sidebar section heading (no route of its own). Keep the parent link active on child pages, with breadcrumbs and a back action. For page 14, link from Billing to <code>/dashboard/usage</code>; page 01 opens <code>/dashboard/business-setup</code>. New links follow role, membership and permission rules.</p>`;
const makeRows=items=>items.map(([i,n,r])=>[i,`<b>${n}</b><div class="routes">${code(r)}</div><div class="entry">${groups[i]}</div>`,features[i]]);
const first=`<div class="label">02 / PAGE FEATURES</div><h1>Business setup, agents and execution</h1><p class="intro">USER workspace: business owner and authorized team.<br>Brief features and the parent navigation entry for each route.</p>${table(['ID','Page / proposed route / navigation','Key features'],makeRows(clients.slice(0,8)),'features')}<div class="note"><b>Shared tabs:</b> AI Office groups pages 02-03; AI Tasks groups 04-06; Approvals groups 07-08. Page 01 starts from Business settings or the first-use setup prompt.</div><p class="footnote">Task creation, execution, cost visibility and approval decisions require their own permissions. Real progress and agent status must come from backend events, not decorative animation.</p>`;
const adminRows=admins.map(([i,role,n,r])=>[i,`<b>${n}</b><div class="routes">${code(r)}</div><div class="entry">${role} • ${groups[i]}</div>`,features[i]]);
const second=`<div class="label">03 / PAGE FEATURES</div><h1>Outputs, commercial controls and admin</h1><p class="intro">Pages 09-15 belong to USER; page 16 to Admin; pages 17-19 to Super Admin.<br>Child pages are opened from their parent list, not separate sidebar links.</p>${table(['ID','Page / proposed route / navigation','Key features'],makeRows(clients.slice(8)).concat(adminRows),'features compact')}<p class="footnote">Package activation is a commercial action; buying an agent does not automatically grant tool permissions. Platform support and finance roles do not receive definition-editing access by default. Sensitive changes require the relevant authorization or approval.</p>`;
const existing=pages[1].replace('02 / EXISTING PAGES','04 / EXISTING PAGES').replace('counted once on page 1','counted once in the new-page tables');
pages.splice(0,pages.length,nav,first,second,existing);
};
