import { pageSlugs, roleSlugs, roleNames, pathFor as typedPathFor, viewFor as typedViewFor, roleForPath as typedRoleForPath } from './routes.js';
import { ietIcon, navIconMap } from './icons.js';
import { createAdminPortal } from './admin-portal-ui.js';
import { createPrincipalPortal } from './principal-portal-ui.js';
import { createHodPortal } from './hod-portal-ui.js';
import { createFacultyPortal } from './faculty-portal-ui.js';
import { createStudentPortal } from './student-portal-ui.js';
const API_BASE_URL=''; // Keep relative for the website; set one absolute origin for a wrapped app.
const isCapacitor = typeof window !== 'undefined' && !!(window.Capacitor?.isNativePlatform?.() || window.Capacitor?.platform === 'android' || window.Capacitor?.platform === 'ios');

// SWR in-memory client cache (30s TTL, invalidated on mutation or logout)
const apiCache = new Map();
const CACHE_TTL_MS = 30000;

export function clearApiCache() {
  apiCache.clear();
}

const app=document.getElementById('app');let csrfToken='';let state=null;let currentView='Overview';let activeRole='';let toastTimer=0;let drawerWasOpen=false;let adminCtrl=null;let principalCtrl=null;let hodCtrl=null;let facultyCtrl=null;let studentCtrl=null;
const esc=(x)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(msg,error=false){const t=document.getElementById('toast');if(!t)return;clearTimeout(toastTimer);t.textContent=msg;t.className='toast show'+(error?' error':'');toastTimer=setTimeout(()=>t.className='toast',3200)}
function apiAddress(path){
  const base = (isCapacitor && window.IET_CONFIG?.apiBaseUrl) ? window.IET_CONFIG.apiBaseUrl : API_BASE_URL;
  return base ? new URL(path, base).toString() : path;
}

// Online / Offline monitor banner
function initNetworkMonitoring() {
  if (typeof document === 'undefined') return;
  let banner = document.getElementById('networkStatusBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'networkStatusBanner';
    banner.className = 'network-banner hidden';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    document.body.prepend(banner);
  }

  let bannerTimer = null;
  function showBanner(text, type, autoHide = false) {
    clearTimeout(bannerTimer);
    banner.textContent = text;
    banner.className = `network-banner ${type}`;
    if (autoHide) {
      bannerTimer = setTimeout(() => {
        banner.className = 'network-banner hidden';
      }, 3500);
    }
  }

  window.addEventListener('offline', () => {
    showBanner('You are currently offline. Showing cached academic data.', 'offline', false);
  });

  window.addEventListener('online', () => {
    showBanner('Back online. Reconnected to IET One.', 'online', true);
  });

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    showBanner('You are currently offline. Showing cached academic data.', 'offline', false);
  }
}
initNetworkMonitoring();

// Theme Controller (Light / Dark Mode with instant localStorage persistence)
export function getTheme() {
  return document.documentElement.getAttribute('data-theme') || (typeof localStorage !== 'undefined' && localStorage.getItem('iet_theme')) || (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}

export function setTheme(theme) {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  root.setAttribute('data-theme', theme);
  try { localStorage.setItem('iet_theme', theme); } catch (e) {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0B0E14' : '#F2F4F8');
  updateThemeToggles();

  // Force synchronous layout flush so colors apply in a single paint without transition lag
  void root.offsetHeight;

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
    });
  });
}

export function toggleTheme() {
  const current = getTheme();
  setTheme(current === 'dark' ? 'light' : 'dark');
}

function updateThemeToggles() {
  const isDark = getTheme() === 'dark';
  const icon = isDark ? 'sun' : 'moon';
  const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
  document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
    btn.innerHTML = ietIcon(icon);
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const toggleBtn = e.target.closest('[data-theme-toggle]');
    if (toggleBtn) {
      toggleTheme();
    }
  });
}

// Centralized resilient API fetch with 8000ms AbortController timeout & safe JSON/HTML handling
async function api(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const cacheKey = `${method}:${url}`;

  // SWR: return cached GET data immediately if fresh (< 30s)
  if (method === 'GET' && !options.noCache && !options.forceRefresh) {
    const cached = apiCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
      return cached.data;
    }
  }

  const timeoutMs = options.timeout ?? 8000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort(options.signal.reason), { once: true });
  }

  const opts = {
    ...options,
    signal: controller.signal,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    credentials:API_BASE_URL?'include':'same-origin'
  };

  if (!['GET', 'HEAD'].includes(method) && csrfToken) {
    opts.headers['x-csrf-token'] = csrfToken;
  }

  let r;
  try {
    r = await fetch(apiAddress(url), opts);
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError' || controller.signal.aborted) {
      const error = new Error('Network request timed out. Please check your connection and retry.');
      error.isTimeout = true;
      error.status = 408;
      throw error;
    }
    const error = new Error(err.message || 'Unable to connect to IET One. Check your network.');
    error.status = 0;
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }

  let data = {};
  const contentType = r.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await r.json();
    } catch {
      data = {};
    }
  } else {
    try {
      const text = await r.text();
      if (text.startsWith('{') || text.startsWith('[')) {
        data = JSON.parse(text);
      } else if (!r.ok) {
        data = { error: r.status === 404 ? 'Resource not found.' : (r.status >= 500 ? 'Server is temporarily unavailable. Please try again.' : `Request failed (${r.status})`) };
      }
    } catch {
      data = {};
    }
  }

  if (!r.ok) {
    const error = new Error(data.error || (r.status === 404 ? 'Resource not found.' : (r.status >= 500 ? 'Server error occurred.' : `Request failed (${r.status})`)));
    error.status = r.status;
    throw error;
  }

  if (method === 'GET' && !options.noCache) {
    apiCache.set(cacheKey, { data, timestamp: Date.now() });
  }

  // Any mutation clears cache
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    apiCache.clear();
  }

  return data;
}

function errorCard(message, retryCallbackStr) {
  return `<div class="card span-12 error-card">
    <div class="error-card-inner">
      <div class="error-card-icon" aria-hidden="true">${ietIcon('alert-triangle', 'iet-icon-lg')}</div>
      <div class="error-card-body">
        <h3 class="error-card-title">Unable to load content</h3>
        <p class="error-card-text">${esc(message || 'An unexpected network error occurred.')}</p>
      </div>
      ${retryCallbackStr ? `<button class="btn small error-retry-btn" type="button" onclick="${esc(retryCallbackStr)}">Retry</button>` : ''}
    </div>
  </div>`;
}

function loadingCard(message = 'Loading…') {
  return `<div class="card span-12 loading-card">
    <div class="loader-spinner" aria-hidden="true"></div>
    <p class="loading-label">${esc(message)}</p>
  </div>`;
}
function loginView(){if(location.pathname!=='/login')history.replaceState({view:'login'},'','/login');app.innerHTML=`<main class="login-page"><section class="login-art"><div><img class="login-seal" src="/logo.png" alt="University of Calicut seal"><h1>Academic operations, clearly connected.</h1><p>IET One brings student records, attendance, marks, and academic approvals into one secure workspace.</p></div><small>University of Calicut · IET One</small></section><section class="login-panel"><div class="login-box"><div style="display:flex;justify-content:flex-end;margin-bottom:12px"><button class="theme-toggle-btn" data-theme-toggle type="button" aria-label="${getTheme()==='dark'?'Switch to light theme':'Switch to dark theme'}" title="${getTheme()==='dark'?'Switch to light theme':'Switch to dark theme'}">${ietIcon(getTheme()==='dark'?'sun':'moon')}</button></div><h2>Sign in</h2><p class="sub">Use your institution-provided account.</p><form class="form" id="loginForm"><div class="field"><label for="username">Register number or staff ID</label><input id="username" name="username" autocomplete="username" required autofocus></div><div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required></div><button class="btn" type="submit">Continue securely</button><p class="helper">Access is limited by your assigned role and academic scope.</p></form></div></section></main>`;
 document.getElementById('loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;button.textContent='Signing in…';try{await api('/api/auth/login',{method:'POST',body:JSON.stringify({username:e.currentTarget.username.value,password:e.currentTarget.password.value})});await load();}catch(err){toast(err.message,true);button.disabled=false;button.textContent='Continue securely';}})}
function role(){return state?.user?.roles?.find(x=>x.role_code===activeRole)?.role_code||state?.user?.roles?.[0]?.role_code||'STUDENT'}
function pathFor(view,roleCode=role()){return typedPathFor(roleCode,view)}
function viewFor(path,roleCode=role()){return typedViewFor(roleCode,path)}
function roleForPath(path){return typedRoleForPath(path)}
async function load(){
  const bootController = new AbortController();
  const bootTimer = setTimeout(() => bootController.abort(), 5000);
  try {
    const me = await api('/api/auth/me', { signal: bootController.signal, timeout: 5000 }).catch(async () => {
      return await api('/api/me', { signal: bootController.signal, timeout: 5000 });
    });
    clearTimeout(bootTimer);
    csrfToken = me.csrfToken;
    state = await api('/api/workspace', { signal: bootController.signal, timeout: 5000 });
    const requestedRole = roleForPath(location.pathname);
    activeRole = state.user.roles.some(x => x.role_code === requestedRole)
      ? requestedRole
      : (state.user.roles.some(x => x.role_code === activeRole)
        ? activeRole
        : state.user.roles[0]?.role_code || 'STUDENT');
    currentView = viewFor(location.pathname, activeRole) || 'Overview';
    const isGenHod = activeRole === 'DEPARTMENT_HEAD' && (state?.isGeneral || state?.department?.is_general === 1 || state?.department?.code === 'EN' || state?.isGeneralHod);
    if (isGenHod && ['Subjects Setup', 'Subject setup', 'Class Tutor Assignment', 'Tutor assignment', 'Approvals', 'Progression'].includes(currentView)) {
      currentView = 'Overview';
      history.replaceState({ view: 'Overview' }, '', pathFor('Overview', activeRole));
    } else if (!viewFor(location.pathname, activeRole)) {
      history.replaceState({ view: 'Overview' }, '', pathFor('Overview', activeRole));
    }
    render();
  } catch (error) {
    clearTimeout(bootTimer);
    state = null;
    activeRole = '';
    currentView = 'Overview';
    adminCtrl = null;
    principalCtrl = null;
    hodCtrl = null;
    facultyCtrl = null;
    studentCtrl = null;
    if (error.status === 401 || error.isTimeout || error.name === 'AbortError' || error.status === 0) {
      loginView();
      if (error.isTimeout || error.name === 'AbortError') {
        toast('Connection timed out. Please sign in.', true);
      }
      return;
    }
    app.innerHTML = `<main class="load-error">
      <img src="/icons/iet-one-192.png" width="56" height="56" alt="IET One">
      <h1>We couldn’t connect to IET One</h1>
      <p>Check your connection and try again. Your sign-in details and academic records have not been cached.</p>
      <div style="display:flex;gap:12px;margin-top:16px;">
        <button class="btn" type="button" onclick="location.reload()">Try again</button>
        <button class="btn secondary" type="button" id="fallbackLoginBtn">Sign In</button>
      </div>
    </main>`;
    document.getElementById('fallbackLoginBtn')?.addEventListener('click', () => loginView());
  } finally {
    clearTimeout(bootTimer);
    const bootEl = document.querySelector('.boot');
    if (bootEl && app.contains(bootEl)) {
      loginView();
    }
  }
}
function badge(status){let c=['APPROVED','ACTIVE','ACCEPTED_BY_TUTOR'].includes(status)?'ok':['RETURNED','RETURNED_TO_FACULTY','RETURNED_BY_HOD','DENIED'].includes(status)?'bad':['PENDING','SUBMITTED_TO_TUTOR','IN_HOD_PACKAGE','SUBMITTED_TO_HOD','DRAFT','PARTIALLY_APPROVED'].includes(status)?'warn':'';return `<span class="badge ${c}">${esc(String(status||'').replaceAll('_',' '))}</span>`}
function primaryNav(r){const isGenHod=r==='DEPARTMENT_HEAD'&&(state?.isGeneral||state?.department?.is_general===1||state?.department?.code==='EN'||state?.isGeneralHod);const choices={INSTITUTION_ADMIN:['Overview','Academic Setup','Accounts','Security'],PRINCIPAL:['Overview','Departments','HoD Recruitment & Assign','Reports','Security'],DEPARTMENT_HEAD:isGenHod?['Overview','Staff Recruitment','My Teaching','Reports','Security']:['Overview','Staff Recruitment','Subjects Setup','Approvals','My Teaching'],FACULTY:state?.isClassTutor?['My Teaching','My Class']:['My Teaching'],CLASS_TUTOR:['My Teaching','My Class'],STUDENT:['Overview','My Records','Attendance','Profile','Security']};return (choices[r]||['Overview']).filter(name=>pageSlugs[r]?.[name])}
function shell(body){const r=role(),isGenHod=r==='DEPARTMENT_HEAD'&&(state?.isGeneral||state?.department?.is_general===1||state?.department?.code==='EN'||state?.isGeneralHod),nav=(r==='FACULTY'||r==='CLASS_TUTOR')?(state?.isClassTutor?['My Teaching','My Class']:['My Teaching']):(isGenHod?['Overview','Staff Recruitment','My Teaching','Reports','Security']:Object.keys(pageSlugs[r]||{})),primary=primaryNav(r);document.body.classList.toggle('student-theme',r==='STUDENT');app.innerHTML=`<div class="shell"><aside class="sidebar" id="mainSidebar" aria-label="${esc(roleNames[r]||r)} navigation"><div class="brand"><img src="/logo.png" alt=""><div><strong>IET ONE</strong><small>${r==='STUDENT'?(state?.studentProfile?.register_number?`${esc(state.studentProfile.register_number)} · ${esc(state.studentProfile.program_code||'CSE')} · S${state.studentProfile.current_semester||1}`:'Student Portal'):(state?.isClassTutor&&(r==='FACULTY'||r==='CLASS_TUTOR')?`Class Tutor · ${esc(state?.tutorClass?.class_name||'Assigned Class')}`:'Academic portal')}</small></div><button class="icon-button drawer-close" id="closeNav" type="button" aria-label="Close navigation">${ietIcon('x')}</button></div><nav class="nav" aria-label="Main navigation">${nav.map(n=>`<a data-nav="${esc(n)}" href="${pathFor(n)}" class="${currentView===n?'active':''}" ${currentView===n?'aria-current="page"':''}>${ietIcon(navIconMap[n]||'overview')}${esc(n)}</a>`).join('')}</nav><div class="sidebar-foot">University of Calicut<span>Role: ${esc(roleNames[r]||r)}</span></div></aside><button class="nav-scrim" id="navScrim" type="button" aria-label="Close navigation" tabindex="-1"></button><section class="main"><header class="topbar"><div class="top-actions"><button class="mobile-toggle" id="navToggle" type="button" aria-label="Open navigation" aria-controls="mainSidebar" aria-expanded="false"><span aria-hidden="true">${ietIcon('menu')}</span></button><a class="mobile-brand" href="${pathFor('Overview')}" data-nav="Overview"><img src="/icons/iet-one-192.png" width="32" height="32" alt=""><strong>IET One</strong></a><span class="crumb">${esc(roleNames[r]||r)} <span aria-hidden="true">/</span> ${esc(currentView)}</span></div><div class="top-actions"><span class="who">${esc(state.user.name)}</span><span class="avatar" aria-hidden="true">${esc(state.user.name.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase())}</span><button class="theme-toggle-btn" data-theme-toggle type="button" aria-label="${getTheme()==='dark'?'Switch to light theme':'Switch to dark theme'}" title="${getTheme()==='dark'?'Switch to light theme':'Switch to dark theme'}">${ietIcon(getTheme()==='dark'?'sun':'moon')}</button><button class="btn secondary signout" id="logout" type="button">${ietIcon('log-out')}Sign out</button></div></header><main class="content">${body}</main></section><nav class="bottom-nav" aria-label="Quick navigation">${primary.map(n=>`<a data-nav="${esc(n)}" href="${pathFor(n)}" class="${currentView===n?'active':''}" ${currentView===n?'aria-current="page"':''}><span class="bottom-glyph" aria-hidden="true">${navGlyph(n)}</span><span>${esc(n)}</span></a>`).join('')}<button class="bottom-more ${primary.includes(currentView)?'':'active'}" id="mobileMore" type="button" aria-controls="mainSidebar" aria-expanded="false"><span class="bottom-glyph" aria-hidden="true">${ietIcon('more-horizontal')}</span><span>More</span></button></nav></div>`;document.querySelectorAll('[data-nav]').forEach(a=>a.addEventListener('click',e=>{if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();if(a.dataset.nav===currentView){closeDrawer();return}history.pushState({view:a.dataset.nav},'',a.getAttribute('href'));currentView=a.dataset.nav;closeDrawer();render();if(window.matchMedia('(max-width:1023px)').matches)document.getElementById('navToggle')?.focus()}));const toggle=document.getElementById('navToggle'),more=document.getElementById('mobileMore'),close=document.getElementById('closeNav'),scrim=document.getElementById('navScrim');toggle.onclick=()=>setDrawer(!document.body.classList.contains('nav-open'));more.onclick=()=>setDrawer(true);close.onclick=()=>setDrawer(false);scrim.onclick=()=>setDrawer(false);document.getElementById('logout').onclick=async()=>{try{await api('/api/auth/logout',{method:'POST'})}finally{clearApiCache();csrfToken='';state=null;activeRole='';adminCtrl=null;principalCtrl=null;hodCtrl=null;facultyCtrl=null;studentCtrl=null;history.replaceState({view:'login'},'','/login');loginView()}};wireForms();setDrawer(false)}
function navGlyph(name){return ietIcon(navIconMap[name]||'overview');}
function goTo(viewName){const r=role(),isGenHod=r==='DEPARTMENT_HEAD'&&(state?.isGeneral||state?.department?.is_general===1||state?.department?.code==='EN'||state?.isGeneralHod);if(isGenHod&&['Subjects Setup','Subject setup','Class Tutor Assignment','Tutor assignment','Approvals','Progression'].includes(viewName)){currentView='Overview';history.pushState({view:'Overview'},'',pathFor('Overview',r));closeDrawer();render();return;}currentView=viewName;history.pushState({view:viewName},'',pathFor(viewName));closeDrawer();render()}
function setDrawer(open){const wasOpen=drawerWasOpen;drawerWasOpen=open;document.body.classList.toggle('nav-open',open);const sidebar=document.getElementById('mainSidebar'),main=document.querySelector('.main'),bottom=document.querySelector('.bottom-nav'),isMobile=window.matchMedia('(max-width:1023px)').matches;if(sidebar){sidebar.toggleAttribute('inert',isMobile&&!open);sidebar.setAttribute('aria-hidden',String(isMobile&&!open))}if(main){main.toggleAttribute('inert',isMobile&&open);main.setAttribute('aria-hidden',String(isMobile&&open))}if(bottom)bottom.toggleAttribute('inert',isMobile&&open);document.getElementById('navToggle')?.setAttribute('aria-expanded',String(open));document.getElementById('mobileMore')?.setAttribute('aria-expanded',String(open));document.getElementById('navToggle')?.setAttribute('aria-label',open?'Close navigation':'Open navigation');if(isMobile&&open&&!wasOpen)document.getElementById('closeNav')?.focus();else if(isMobile&&!open&&wasOpen)document.getElementById('navToggle')?.focus()}
function closeDrawer(){setDrawer(false)}
function card(title,body,span='span-6'){return `<section class="card ${span}"><h2 class="section-title">${title}</h2>${body}</section>`}
function metric(label,value){return `<section class="card kpi-card"><div class="metric-label">${label}</div><div class="metric">${esc(value)}</div></section>`}
function header(title,desc){return `<div class="page-head"><div><h1>${title}</h1><p class="sub">${desc}</p></div></div>`}
function empty(text){return `<div class="empty">${esc(text)}</div>`}
function render(){const r=role();const isGenHod=r==='DEPARTMENT_HEAD'&&(state?.isGeneral||state?.department?.is_general===1||state?.department?.code==='EN'||state?.isGeneralHod);if(isGenHod&&['Subjects Setup','Subject setup','Class Tutor Assignment','Tutor assignment','Approvals','Progression'].includes(currentView)){currentView='Overview';history.replaceState({view:'Overview'},'',pathFor('Overview',r));}let body='';if(!adminCtrl&&state){adminCtrl=createAdminPortal({esc,badge,card,metric,header,empty,api,toast,pathFor,getState:()=>state,reloadState,goTo,render,errorCard,loadingCard,ietIcon});}if(!principalCtrl&&state){principalCtrl=createPrincipalPortal({esc,badge,card,metric,header,empty,api,toast,pathFor,getState:()=>state,reloadState,goTo,render,errorCard,loadingCard,ietIcon});}if(!hodCtrl&&state){hodCtrl=createHodPortal({esc,badge,card,metric,header,empty,api,toast,pathFor,getState:()=>state,reloadState,goTo,render,errorCard,loadingCard,ietIcon});}if(!facultyCtrl&&state){facultyCtrl=createFacultyPortal({esc,badge,card,metric,header,empty,api,toast,pathFor,getState:()=>state,reloadState,goTo,render,errorCard,loadingCard,ietIcon});}if(!studentCtrl&&state){studentCtrl=createStudentPortal({esc,badge,card,metric,header,empty,api,toast,pathFor,getState:()=>state,reloadState,goTo,render,errorCard,loadingCard,ietIcon});}if(r==='INSTITUTION_ADMIN'&&adminCtrl){if(currentView==='Overview')body=adminCtrl.renderOverview();else if(currentView==='Principal Recruiter')body=adminCtrl.renderPrincipal();else if(currentView==='Scheme Creation')body=adminCtrl.renderSchemes();else if(currentView==='Department Creation')body=adminCtrl.renderDepartments();else if(currentView==='Academic Year'||currentView==='academic-year')body=adminCtrl.renderAcademicYear();else if(currentView==='Academic Setup')body=adminCtrl.renderAcademicSetup();else if(currentView==='Accounts')body=adminCtrl.renderAccounts();else if(currentView==='Audit')body=adminCtrl.renderAudit();else if(currentView==='Print Templates'||currentView==='print-templates')body=adminCtrl.renderPrintTemplates();else if(currentView==='Security')body=adminCtrl.renderSecurity();else body=adminCtrl.renderOverview();}else if(r==='PRINCIPAL'&&principalCtrl){if(currentView==='Overview')body=principalCtrl.renderOverview();else if(currentView==='Departments')body=principalCtrl.renderDepartments();else if(currentView==='HoD Recruitment & Assign'||currentView==='Staff')body=principalCtrl.renderHodRecruiter();else if(currentView==='Reports')body=principalCtrl.renderReports();else if(currentView==='Security')body=principalCtrl.renderSecurity();else body=principalCtrl.renderOverview();}else if(r==='DEPARTMENT_HEAD'&&hodCtrl){if(currentView==='Overview')body=hodCtrl.renderOverview();else if(currentView==='Staff Recruitment'||currentView==='Staff')body=hodCtrl.renderStaffRecruitment();else if(currentView==='Subjects Setup'||currentView==='Subject setup')body=hodCtrl.renderSubjectsSetup();else if(currentView==='Class Tutor Assignment'||currentView==='Tutor assignment')body=hodCtrl.renderClassTutors();else if(currentView==='Approvals')body=hodCtrl.renderApprovals();else if(currentView==='Progression')body=hodCtrl.renderProgression();else if(currentView==='My Teaching'||currentView==='My teaching')body=hodCtrl.renderMyTeaching();else if(currentView==='Reports')body=hodCtrl.renderReports();else if(currentView==='Security')body=hodCtrl.renderSecurity();else body=hodCtrl.renderOverview();}else if((r==='FACULTY'||r==='CLASS_TUTOR')&&facultyCtrl){if(currentView==='My Class'||['Admissions','Submissions','Progression','Activity Attendance'].includes(currentView))body=facultyCtrl.renderMyClass(currentView);else if(currentView==='Security')body=facultyCtrl.renderSecurity();else body=facultyCtrl.renderMyTeaching();}else if(r==='STUDENT'&&studentCtrl){if(currentView==='My Records')body=studentCtrl.renderRecords();else if(currentView==='Attendance')body=studentCtrl.renderAttendance();else if(currentView==='Profile')body=studentCtrl.renderProfile();else if(currentView==='Security')body=studentCtrl.renderSecurity();else body=studentCtrl.renderOverview();}else{if(currentView==='Security')body=securityView();else if(currentView==='Overview')body=overview(r);else if(r==='STUDENT'&&['My Records','Attendance','Profile'].includes(currentView))body=studentView(currentView);else body=overview(r);}shell(body)}
function overview(r){let cards=`<div class="kpi-grid span-12">${metric('Students',state.stats.students||0)}${metric('Departments',state.stats.departments||0)}${metric('Pending records',state.stats.pending||0)}${metric('Role',roleNames[r])}</div>`;let intro=card('Your workspace',`<p class="sub">Signed in as <strong>${esc(state.user.name)}</strong>.</p><p>Role-scoped access is applied by the server to each action and record. Use the navigation to continue your academic workflow.</p><div class="actions"><span class="badge ok">Secure session</span><span class="badge">${esc(roleNames[r])}</span></div>`,'span-8');let alerts=card('Recent notifications',state.notifications?.length?state.notifications.slice(0,5).map(n=>`<div class="row"><div class="row-main"><strong>${esc(n.title)}</strong><small>${esc(n.body)}</small></div>${badge(n.read_at?'READ':'NEW')}</div>`).join(''):empty('No notifications yet.'),'span-4');return header('Good day, '+esc(state.user.name.split(' ')[0]),'Your academic operations, in one place.')+`<div class="grid">${cards}${intro}${alerts}</div>`}
function securityView(){return header('Account security','Change your password using your current password. Your other active sessions will be signed out.')+`<div class="grid">${card('Change password',`<form class="form" data-action="password"><div class="field"><label>Current password</label><input name="currentPassword" type="password" autocomplete="current-password" required></div><div class="field"><label>New password</label><input name="newPassword" type="password" autocomplete="new-password" minlength="12" maxlength="200" required><small class="helper">Use at least 12 characters.</small></div><div class="field"><label>Confirm new password</label><input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" maxlength="200" required></div><button class="btn">Update password</button></form>`,'span-6')}</div>`}
function academicSetupView(){const draftSemesters=(state.semesters||[]).filter(s=>s.version_status==='DRAFT'),publishedSemesters=(state.semesters||[]).filter(s=>s.version_status==='PUBLISHED'),draftSubjects=(state.adminSchemeSubjects||[]).filter(s=>s.version_status==='DRAFT');return header('Academic structure','Configure programmes, versioned schemes, subjects, assessment components, academic years, intakes, and class groups. Published scheme versions are immutable.')+`<div class="grid">${card('Create programme',`<form class="form" data-action="program"><div class="field"><label>Owning department</label><select name="departmentId" required>${(state.departments||[]).filter(d=>d.status==='ACTIVE').map(d=>`<option value="${d.id}">${esc(d.code)} · ${esc(d.name)}</option>`).join('')}</select></div><div class="field"><label>Programme code</label><input name="code" required maxlength="24"></div><div class="field"><label>Programme name</label><input name="name" required minlength="4"></div><div class="field"><label>Credential</label><input name="credential" required value="B.Tech"></div><div class="field"><label>Semester count</label><input name="durationSemesters" type="number" min="2" max="16" step="2" value="8" required></div><button class="btn">Create programme</button></form>`,'span-4')}${card('Create scheme',`<form class="form" data-action="scheme"><div class="field"><label>Programme</label><select name="programId" required>${(state.programs||[]).map(p=>`<option value="${p.id}">${esc(p.code)} · ${esc(p.name)}</option>`).join('')}</select></div><div class="field"><label>Scheme code</label><input name="code" required maxlength="24"></div><div class="field"><label>Scheme name</label><input name="name" required minlength="3"></div><button class="btn">Create scheme</button></form>`,'span-4')}${card('Create draft version',`<form class="form" data-action="schemeVersion"><div class="field"><label>Scheme</label><select name="schemeId" required>${(state.schemes||[]).map(x=>`<option value="${x.id}">${esc(x.program_code)} · ${esc(x.code)}</option>`).join('')}</select></div><div class="field"><label>Version code</label><input name="versionCode" required value="1.0" maxlength="20"></div><p class="helper">Semester rows are generated from the programme length.</p><button class="btn">Create draft</button></form>`,'span-4')}${card('Map subject to draft semester',`<form class="form" data-action="schemeSubject"><div class="field"><label>Draft semester</label><select name="semesterId" required>${draftSemesters.map(s=>`<option value="${s.id}">${esc(s.program_code)} · ${esc(s.scheme_code)} v${esc(s.version_code)} · S${s.semester_no}</option>`).join('')}</select></div><div class="field"><label>Active subject</label><select name="subjectId" required>${(state.subjects||[]).filter(s=>s.status==='ACTIVE').map(s=>`<option value="${s.id}">${esc(s.code)} · ${esc(s.title)}</option>`).join('')}</select></div><button class="btn" ${draftSemesters.length?'':'disabled'}>Add subject</button>${draftSemesters.length?'':'<p class="helper">Create a draft version first.</p>'}</form>`,'span-4')}${card('Add assessment component',`<form class="form" data-action="component"><div class="field"><label>Draft scheme subject</label><select name="schemeSubjectId" required>${draftSubjects.map(s=>`<option value="${s.id}">${esc(s.scheme_code)} v${esc(s.version_code)} · S${s.semester_no} · ${esc(s.subject_code)}</option>`).join('')}</select></div><div class="field"><label>Component code</label><input name="code" required maxlength="24"></div><div class="field"><label>Component name</label><input name="name" required minlength="2"></div><div class="field"><label>Kind</label><select name="kind"><option value="ASSIGNMENT">Assignment</option><option value="SERIES_EXAM">Series exam</option><option value="OTHER">Other</option></select></div><div class="field"><label>Maximum score</label><input name="maxScore" type="number" min="0.01" step="0.01" required></div><div class="field"><label>Weight (0–1)</label><input name="weight" type="number" min="0" max="1" step="0.01" value="1" required></div><div class="field"><label>Order</label><input name="sortOrder" type="number" min="1" max="50" value="1" required></div><button class="btn" ${draftSubjects.length?'':'disabled'}>Add component</button></form>`,'span-4')}${card('Scheme subject readiness',(state.adminSchemeSubjects||[]).map(s=>`<div class="row"><div class="row-main"><strong>${esc(s.scheme_code)} v${esc(s.version_code)} · S${s.semester_no} · ${esc(s.subject_code)}</strong><small>${esc(s.subject_title)} · ${s.component_count} assessment components</small></div>${badge(s.version_status)}</div>`).join('')||empty('No scheme subjects configured.'),'span-4')}${card('Scheme version publication',(state.schemeVersions||[]).map(v=>`<div class="row"><div class="row-main"><strong>${esc(v.program_code)} · ${esc(v.scheme_code)} v${esc(v.version_code)}</strong><small>${esc(v.status)}</small></div>${badge(v.status)}${v.status==='DRAFT'?`<button class="btn small" data-publish-scheme="${v.id}">Validate and publish</button>`:''}</div>`).join('')||empty('No schemes configured.'),'span-8')}${card('Create academic year',`<form class="form" data-action="academicYear"><div class="field"><label>Code</label><input name="code" required placeholder="2027-28"></div><div class="field"><label>Starts on</label><input name="startsOn" type="date" required></div><div class="field"><label>Ends on</label><input name="endsOn" type="date" required></div><button class="btn">Add academic year</button></form><div class="list">${(state.academicYears||[]).map(y=>`<div class="row"><div class="row-main"><strong>${esc(y.code)}</strong><small>${esc(y.starts_on)} – ${esc(y.ends_on)}</small></div>${badge(y.status)}</div>`).join('')||empty('No academic years.')}</div>`,'span-4')}${card('Admission categories',`<form class="form" data-action="admissionCategory"><div class="field"><label>Category code</label><input name="code" required maxlength="20"></div><div class="field"><label>Category name</label><input name="name" required minlength="3"></div><button class="btn">Add category</button></form><div class="list">${(state.admissionCategories||[]).map(c=>`<div class="row"><div class="row-main"><strong>${esc(c.code)}</strong><small>${esc(c.name)}</small></div>${badge(c.status)}</div>`).join('')||empty('No admission categories.')}</div>`,'span-4')}${card('Create intake',`<form class="form" data-action="intake"><div class="field"><label>Programme</label><select name="programId" required>${(state.programs||[]).map(p=>`<option value="${p.id}">${esc(p.code)}</option>`).join('')}</select></div><div class="field"><label>Published scheme version</label><select name="schemeVersionId" required>${(state.schemeVersions||[]).filter(v=>v.status==='PUBLISHED').map(v=>`<option value="${v.id}">${esc(v.program_code)} · ${esc(v.scheme_code)} v${esc(v.version_code)}</option>`).join('')}</select></div><div class="field"><label>Admission category</label><select name="categoryId" required>${(state.admissionCategories||[]).filter(c=>c.status==='ACTIVE').map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div><div class="field"><label>Academic year</label><select name="academicYearId" required>${(state.academicYears||[]).filter(y=>y.status==='ACTIVE').map(y=>`<option value="${y.id}">${esc(y.code)}</option>`).join('')}</select></div><div class="field"><label>Intake code</label><input name="code" required maxlength="30"></div><label class="helper"><input name="admissionOpen" type="checkbox" checked> Open admissions now</label><button class="btn">Create intake</button></form>`,'span-4')}${card('Intakes and admission windows',(state.intakes||[]).map(i=>`<div class="row"><div class="row-main"><strong>${esc(i.code)} · ${esc(i.program_code)}</strong><small>${esc(i.category)} · ${esc(i.academic_year)} · v${esc(i.version_code)}</small></div>${badge(i.admission_open?'OPEN':'CLOSED')}<button class="btn secondary small" data-intake-open="${i.id}" data-open="${i.admission_open?'false':'true'}">${i.admission_open?'Close':'Open'} admissions</button></div>`).join('')||empty('No intakes configured.'),'span-12')}${card('Create class group',`<form class="form" data-action="classGroup"><div class="field"><label>Published semester</label><select name="semesterId" required>${publishedSemesters.map(s=>`<option value="${s.id}">${esc(s.program_code)} · ${esc(s.scheme_code)} v${esc(s.version_code)} · S${s.semester_no}</option>`).join('')}</select></div><div class="field"><label>Academic year</label><select name="academicYearId" required>${(state.academicYears||[]).filter(y=>y.status==='ACTIVE').map(y=>`<option value="${y.id}">${esc(y.code)}</option>`).join('')}</select></div><div class="field"><label>Section</label><input name="sectionCode" required maxlength="8" value="B"></div><div class="field"><label>Display name</label><input name="displayName" required minlength="3"></div><button class="btn" ${publishedSemesters.length?'':'disabled'}>Create class group</button></form>`,'span-4')}${card('Class groups',(state.adminClassGroups||[]).map(g=>`<div class="row"><div class="row-main"><strong>${esc(g.display_name)}</strong><small>${esc(g.program_code)} · S${g.semester_no} · ${esc(g.academic_year)} · ${g.student_count} students</small></div></div>`).join('')||empty('No class groups configured.'),'span-8')}</div>`}
function adminView(view){if(view==='Academic setup')return academicSetupView();if(view==='Students')return header('Student records','Correct a student legal name only when authorized; a reason is required and the change is audited.')+`<div class="grid">${card('Student identity corrections',(state.adminStudents||[]).map(st=>`<form class="form correction-form" data-action="studentCorrection"><input type="hidden" name="studentId" value="${st.id}"><div class="row-main"><strong>${esc(st.register_number)} · ${esc(st.legal_name)}</strong><small>${esc(st.program_code||'No programme')} · ${st.semester_no?`S${st.semester_no}`:'No active semester'}${st.class_name?' · '+esc(st.class_name):''}</small></div><div class="field"><label>Correct legal name</label><input name="legalName" value="${esc(st.legal_name)}" minlength="3" maxlength="160" required></div><div class="field"><label>Correction reason</label><input name="reason" minlength="8" maxlength="300" required></div><button class="btn secondary small">Save audited correction</button></form>`).join('')||empty('No student records.'),'span-12')}</div>`;if(view==='Accounts')return header('Accounts and roles','Provision individual accounts. Temporary passwords are shown once; deliver them through an approved private channel.')+`<div class="grid">${card('Create staff account',`<form class="form" data-action="user"><div class="field"><label>Full name</label><input name="name" required minlength="3"></div><div class="field"><label>Username</label><input name="username" required minlength="3" autocomplete="off"></div><div class="field"><label>Employee number</label><input name="employeeNo" required></div><div class="field"><label>Department membership</label><select name="departmentId">${(state.departments||[]).map(d=>`<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></div><div class="field"><label>Initial role</label><select name="role"><option value="FACULTY">Faculty</option><option value="CLASS_TUTOR">Class Tutor</option><option value="PRINCIPAL">Principal</option></select></div><button class="btn">Create account</button></form>`,'span-5')}${card('Accounts',(state.users||[]).map(u=>`<div class="row"><div class="row-main"><strong>${esc(u.display_name)}</strong><small>${esc(u.roles||'No role')}</small></div>${badge(u.status)}${u.id!==state.user.id?`<button class="btn secondary small" data-entity-status="user" data-id="${u.id}" data-next-status="${u.status==='ACTIVE'?'DISABLED':'ACTIVE'}">${u.status==='ACTIVE'?'Disable':'Reactivate'}</button>`:''}</div>`).join('')||empty('No accounts.'),'span-7')}</div>`;if(view==='Audit')return header('Audit log','Recent account, academic, attendance, mark, and approval actions.')+`<div class="grid">${card('Recent events',(state.audit||[]).map(a=>`<div class="row"><div class="row-main"><strong>${esc(a.action)} · ${esc(a.entity_type)} #${esc(a.entity_id)}</strong><small>${esc(a.reason||'No reason provided')} · ${esc(a.created_at)}</small></div></div>`).join('')||empty('No audit events.'),'span-12')}</div>`;if(view==='Departments')return header('Departments','Manage institution academic units. Existing academic history is retained; departments are deactivated, never deleted.')+`<div class="grid">${card('Add department',`<form class="form two" data-action="department"><div class="field"><label>Department code</label><input name="code" required maxlength="20" placeholder="EEE"></div><div class="field"><label>Name</label><input name="name" required maxlength="120" placeholder="Electrical Engineering"></div><button class="btn field full">Create department</button></form>`,'span-4')}${card('Department directory',(state.departments||[]).map(d=>`<div class="row"><div class="row-main"><strong>${esc(d.name)}</strong><small>${esc(d.code)}${d.is_general?' · General':''}</small></div>${badge(d.status)}<button class="btn secondary small" data-entity-status="department" data-id="${d.id}" data-next-status="${d.status==='ACTIVE'?'INACTIVE':'ACTIVE'}">${d.status==='ACTIVE'?'Deactivate':'Reactivate'}</button></div>`).join('')||empty('No departments.'),'span-8')}</div>`;
return header('Subjects','Manage the subject catalog. Marks and attendance are not editable by Institution Admin.')+`<div class="grid">${card('Add subject',`<form class="form" data-action="subject"><div class="field"><label>Department</label><select name="departmentId" required>${(state.departments||[]).map(d=>`<option value="${d.id}">${esc(d.code)} · ${esc(d.name)}</option>`).join('')}</select></div><div class="field"><label>Subject code</label><input name="code" required maxlength="20" placeholder="CSE202"></div><div class="field"><label>Title</label><input name="title" required maxlength="160"></div><div class="field"><label>Credits</label><input name="credits" type="number" min="0" max="30" step="0.5" value="3"></div><button class="btn">Create subject</button></form>`,'span-4')}${card('Subject catalog',(state.subjects||[]).map(s=>`<div class="row"><div class="row-main"><strong>${esc(s.title)}</strong><small>${esc(s.code)} · ${esc(s.department)}</small></div><span class="badge">${esc(s.credits)} credits</span>${badge(s.status)}<button class="btn secondary small" data-entity-status="subject" data-id="${s.id}" data-next-status="${s.status==='ACTIVE'?'INACTIVE':'ACTIVE'}">${s.status==='ACTIVE'?'Deactivate':'Reactivate'}</button></div>`).join('')||empty('No subjects.'),'span-8')}</div>`}
function principalView(view){const staff=state.staff||[],departments=state.departments||[],directory=staff.map(s=>`<div class="row"><div class="row-main"><strong>${esc(s.legal_name)}</strong><small>${esc(s.employee_no)}</small></div>${s.department?badge('HOD'):badge('STAFF')}</div>`).join('')||empty('No staff profiles.');if(view==='Reports'){const statuses=state.principalApprovalReport||[],attendance=state.principalAttendanceTrend||[],marks=state.principalMarksReport||[],classes=state.principalClassMonitor||[];return header('Institution reports','Current database summaries for class coverage, approval status, observed attendance trends, and finalized component marks.')+`<div class="grid">${card('Class monitor',classes.map(c=>`<div class="row"><div class="row-main"><strong>${esc(c.program_code)} · ${esc(c.display_name)}</strong><small>Semester ${c.semester_no} · ${c.student_count} active students · Tutor: ${esc(c.tutor_name||'Not assigned')}</small></div></div>`).join('')||empty('No class groups configured.'),'span-12')}${card('Approval status',statuses.map(x=>`<div class="row"><div class="row-main"><strong>${esc(x.record_kind)} · ${esc(x.status.replaceAll('_',' '))}</strong></div><span class="badge">${x.record_count}</span></div>`).join('')||empty('No academic records yet.'),'span-4')}${card('Monthly observed attendance',`<p class="helper">PRESENT and LATE count as attended; EXCUSED is excluded from the denominator. This is descriptive, not policy-certified.</p>${attendance.map(x=>`<div class="row"><div class="row-main"><strong>${esc(x.month)} · ${esc(x.observed_rate??'—')}%</strong><small>${x.attended} attended · ${x.absent} absent · ${x.excused} excused of ${x.recorded} entries</small></div></div>`).join('')||empty('No finalized attendance entries.')}`,'span-8')}${card('Finalized assessment component averages',marks.map(x=>`<div class="row"><div class="row-main"><strong>${esc(x.department_code)} · ${esc(x.subject_code)} — ${esc(x.subject_title)}</strong><small>Semester ${x.semester_no} · ${x.scored_components} scores</small></div><span class="badge">${esc(x.component_average??'—')}%</span></div>`).join('')||empty('No finalized marks yet.'),'span-12')}</div>`;}if(view==='Departments')return header('Department monitor','Institution-level summary across academic departments.')+`<div class="grid"><div class="kpi-grid span-12">${metric('Students',state.stats.students||0)}${metric('Departments',state.stats.departments||0)}</div>${card('Departments',departments.map(d=>`<div class="row"><div class="row-main"><strong>${esc(d.name)}</strong><small>${esc(d.student_count||0)} active students</small></div><span class="badge">${esc(d.pending_records||0)} pending approvals</span></div>`).join('')||empty('No departments are configured.'),'span-12')}</div>`;if(view==='Staff')return header('Staff and appointments','Assign or change a department head. The selected staff member receives department-scoped access.')+`<div class="grid">${card('Department-head appointment',`<form class="form" data-action="appoint"><div class="field"><label>Department</label><select name="departmentId" required>${departments.map(d=>`<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></div><div class="field"><label>Staff member</label><select name="staffId" required>${staff.map(s=>`<option value="${s.id}">${esc(s.legal_name)}${s.department?' · Current HOD: '+esc(s.department):''}</option>`).join('')}</select></div><button class="btn">Assign as HOD</button></form>`,'span-5')}${card('Staff directory',directory,'span-7')}</div>`;return header('Institution overview','Monitor departments and staff workflows.')+`<div class="grid"><div class="kpi-grid span-12">${metric('Students',state.stats.students||0)}${metric('Departments',state.stats.departments||0)}</div>${card('Department activity',departments.map(d=>`<div class="row"><div class="row-main"><strong>${esc(d.name)}</strong><small>${esc(d.student_count||0)} active students</small></div><span class="badge">${esc(d.pending_records||0)} pending approvals</span></div>`).join('')||empty('No departments are configured.'),'span-7')}${card('Staff directory',directory,'span-5')}</div>`}
function hodView(view){if(view==='Reports'){const a=state.hodAttendanceTrend||[],m=state.hodMarksReport||[],st=state.hodApprovalReport||[];return header('Department reports','Department-scoped summaries of approved attendance, finalized marks, and record workflow status.')+`<div class="grid">${card('Approval status',st.map(x=>`<div class="row"><div class="row-main"><strong>${esc(x.record_kind)} · ${esc(x.status.replaceAll('_',' '))}</strong></div><span class="badge">${x.record_count}</span></div>`).join('')||empty('No records in this department.'),'span-4')}${card('Observed attendance by month',`<p class="helper">PRESENT and LATE count as attended; EXCUSED is excluded. Descriptive only, not a policy-certified total.</p>${a.map(x=>`<div class="row"><div class="row-main"><strong>${esc(x.month)} · ${esc(x.observed_rate??'—')}%</strong><small>${x.attended} attended · ${x.absent} absent · ${x.excused} excused</small></div></div>`).join('')||empty('No finalized attendance entries.')}`,'span-8')}${card('Finalized component averages',m.map(x=>`<div class="row"><div class="row-main"><strong>${esc(x.subject_code)} · ${esc(x.subject_title)}</strong><small>Semester ${x.semester_no} · ${x.scored_components} scores</small></div><span class="badge">${esc(x.component_average??'—')}%</span></div>`).join('')||empty('No finalized marks yet.'),'span-12')}</div>`;}if(view==='My teaching'){const os=state.offerings||[];return header('My teaching','Your own current faculty assignments, separate from department-wide HOD oversight.')+`<div class="grid">${os.length?os.map(o=>`<div class="card span-6"><h2 class="section-title">${esc(o.subject_code)} · ${esc(o.subject_title)}</h2><p class="sub">${esc(o.class_name)} · Semester ${o.semester_no} · ${o.student_count} students</p></div>`).join(''):card('No active teaching assignments',empty('There are no current faculty assignments on your staff account.'),'span-12')}</div>`;}if(view==='Progression'){const ps=state.hodProgressions||[];return header('Progression review','Approve only the next semester class group. Prior attempts remain in the academic history.')+`<div class="grid">${ps.length?ps.map(p=>`<section class="card span-12"><div class="row-main"><strong>${esc(p.register_number)} · ${esc(p.legal_name)}</strong><small>Semester ${p.from_semester} to ${p.target_semester} · ${esc(p.reason)}</small></div><div class="actions" style="margin-top:12px"><select data-target-class="${p.id}">${(state.classGroups||[]).filter(g=>g.semester_no===p.target_semester).map(g=>`<option value="${g.id}">${esc(g.display_name)}</option>`).join('')}</select><button class="btn teal small" data-progress="approve" data-id="${p.id}">Approve progression</button><button class="btn danger small" data-progress="return" data-id="${p.id}">Return / deny</button></div></section>`).join(''):empty('No pending progression requests.')}</div>`;}if(view==='Subject setup')return header('Subject setup','Create class subject offerings and assign eligible faculty. Access is limited to your department and configured eligibility list.')+`<div class="grid">${card('Create offering and assign faculty',`<form class="form" data-action="offering"><div class="field"><label>Class group</label><select name="classGroupId">${(state.classGroups||[]).map(g=>`<option value="${g.id}">${esc(g.display_name)}</option>`).join('')}</select></div><div class="field"><label>Scheme subject</label><select name="schemeSubjectId">${(state.schemeSubjects||[]).map(s=>`<option value="${s.id}">S${s.semester_no} · ${esc(s.code)} ${esc(s.title)}</option>`).join('')}</select></div><div class="field"><label>Faculty</label><select name="staffId">${(state.staffDirectory||[]).map(s=>`<option value="${s.id}">${esc(s.legal_name)} · ${esc(s.department)}</option>`).join('')}</select></div><button class="btn">Save subject assignment</button></form>`,'span-5')}${card('Department offerings',(state.hodOfferings||[]).map(o=>`<div class="row"><div class="row-main"><strong>${esc(o.code)} · ${esc(o.title)}</strong><small>${esc(o.class_name)} · Semester ${o.semester_no}</small></div>${badge('ACTIVE')}</div>`).join('')||empty('No offerings configured.'),'span-7')}</div>`;if(view==='Tutor assignment')return header('Class tutor assignment','Assign a separate tutor to each class. Assignment scope is enforced on every Tutor action.')+`<div class="grid">${card('Assign or change tutor',`<form class="form" data-action="classTutor"><div class="field"><label>Class group</label><select name="classGroupId">${(state.classGroups||[]).map(g=>`<option value="${g.id}">${esc(g.display_name)}</option>`).join('')}</select></div><div class="field"><label>Tutor</label><select name="staffId">${(state.staffDirectory||[]).map(s=>`<option value="${s.id}">${esc(s.legal_name)} · ${esc(s.department)}</option>`).join('')}</select></div><button class="btn">Assign tutor</button></form>`,'span-6')}${card('Current tutor assignments',(state.currentTutors||[]).map(t=>`<div class="row"><div class="row-main"><strong>${esc(t.display_name)} · ${esc(t.legal_name)}</strong><small>${esc(t.employee_no)} · Semester ${t.semester_no}</small></div>${badge('ACTIVE')}</div>`).join('')||empty('No active tutor assignments.'),'span-6')}</div>`;const items=state.packages||[];return header('Approval inbox','Review class package items individually. Returns require a reason and preserve the submitted revision.')+`<div class="grid">${items.length?items.map(i=>`<section class="card span-12"><div class="row-main"><strong>${esc(i.subject_code)} · ${esc(i.subject_title)} — ${esc(i.record_kind)}</strong><small>${esc(i.class_name)} · Submitted by ${esc(i.faculty_name)} · ${badge(i.batch_status)}</small></div><div class="actions" style="margin-top:14px"><button class="btn teal small" data-decision="approve" data-id="${i.item_id}">Approve final</button><button class="btn danger small" data-decision="return" data-id="${i.item_id}">Return with reason</button></div></section>`).join(''):card('All caught up',empty('No packages are awaiting your decision.'),'span-12')}</div>`}
function facultyView(view){const offers=state.offerings||[];return header(view==='Submissions'?'Submission history':'My teaching','Assigned subjects only. Marks preview uses the assessment-component weights configured for the published scheme.')+`<div class="grid">${offers.length?offers.map(o=>`<section class="card span-6"><h2 class="section-title">${esc(o.subject_code)} · ${esc(o.subject_title)}</h2><p class="sub">${esc(o.class_name)} · Semester ${esc(o.semester_no)} · ${esc(o.student_count)} students</p><div class="actions"><button class="btn small" data-faculty="attendance" data-offer="${o.offering_id}">New attendance</button><button class="btn secondary small" data-faculty="marks" data-offer="${o.offering_id}">New marks</button><button class="btn secondary small" data-mark-preview="${o.offering_id}">Weighted-mark preview</button></div></section>`).join(''):empty('No active subject assignments.')}${card('Recent batches',(state.batches||[]).map(b=>`<div class="row"><div class="row-main"><strong>${esc(b.subject_title)} · ${esc(b.record_kind)}</strong><small>${esc(b.class_name)} · Revision ${b.revision_no}</small></div>${badge(b.status)}${['DRAFT','RETURNED_TO_FACULTY'].includes(b.status)?`<button class="btn small" data-submit-batch="${b.id}">Submit</button>`:''}</div>`).join('')||empty('No batches created.'),'span-12')}</div>`}
function tutorView(view){if(view==='Admissions')return header('Student admission','Admit a student into your assigned class. A one-time initial password is displayed only once.')+`<div class="grid">${card('Admit student',`<form class="form" data-action="admission"><div class="field"><label>Student legal name</label><input name="legalName" required minlength="3"></div><div class="field"><label>Register number</label><input name="registerNumber" required minlength="4"></div><button class="btn">Create student record</button></form>`,'span-6')}${card('Current roster',(state.students||[]).map(s=>`<div class="row"><div class="row-main"><strong>${esc(s.legal_name)}</strong><small>${esc(s.register_number)}</small></div>${badge(s.status)}</div>`).join('')||empty('No students assigned.'),'span-6')}</div>`;if(view==='My Class')return header('My class','Roster and assigned-subject completeness.')+`<div class="grid">${card('Student roster',(state.students||[]).map(s=>`<div class="row"><div class="row-main"><strong>${esc(s.legal_name)}</strong><small>${esc(s.register_number)} · Enrollment ${esc(s.status)}</small></div></div>`).join('')||empty('No students assigned.'),'span-12')}</div>`;
if(view==='Progression')return header('Progression requests','Request progression with a reason; the HOD decides.')+`<div class="grid">${card('Request progression',`<form class="form" data-action="progression"><div class="field"><label>Student enrollment</label><select name="enrollmentId">${(state.students||[]).map(s=>`<option value="${s.enrollment_id}">${esc(s.register_number)} · ${esc(s.legal_name)}</option>`).join('')}</select></div><div class="field"><label>Target semester</label><select name="targetSemesterId">${Array.from({length:8},(_,i)=>`<option value="${i+1}">Semester ${i+1}</option>`).join('')}</select></div><div class="field"><label>Reason</label><textarea name="reason" minlength="4" required></textarea></div><button class="btn">Send for HOD review</button></form>`,'span-5')}${card('Request history',(state.progressions||[]).map(p=>`<div class="row"><div class="row-main"><strong>${esc(p.register_number)} · ${esc(p.legal_name)}</strong><small>${esc(p.reason)}</small></div>${badge(p.status)}</div>`).join('')||empty('No progression requests.'),'span-7')}</div>`;
if(view==='Activity Attendance')return header('Additional activity attendance','Recorded separately. Inclusion in official totals stays disabled until an attendance policy is published.')+`<div class="grid">${card('Record activity hours',`<form class="form" data-action="activity"><div class="field"><label>Activity name</label><input name="name" required minlength="3" placeholder="Union work hour"></div><div class="field"><label>Date</label><input name="date" type="date" required></div><div class="field"><label>Duration (minutes)</label><input name="minutes" type="number" min="1" max="720" value="60" required></div><div class="field"><label>Students present</label><div>${(state.students||[]).map(s=>`<label class="helper"><input type="checkbox" name="enrollmentIds" value="${s.enrollment_id}" checked> ${esc(s.register_number)}</label>`).join('<br>')}</div></div><button class="btn">Save activity attendance</button></form>`,'span-6')}${card('Policy status',`<p>The seed policy is <strong>Draft</strong>. Additional activity is stored independently and is not included in an official attendance percentage until an authorized policy version is published.</p><span class="badge warn">Calculation not active</span>`,'span-6')}</div>`;
const batches=state.batches||[];return header('Submission tracker','Review faculty records, then submit a complete class package to the HOD.')+`<div class="grid">${card('Faculty records',batches.map(b=>`<div class="row"><div class="row-main"><strong>${esc(b.subject_title)} · ${esc(b.record_kind)}</strong><small>${esc(b.faculty_name)} · Revision ${b.revision_no}</small></div>${badge(b.status)}${b.status==='SUBMITTED_TO_TUTOR'?`<div class="actions"><button class="btn teal small" data-review="accept" data-id="${b.id}">Accept</button><button class="btn danger small" data-review="return" data-id="${b.id}">Return</button></div>`:''}</div>`).join('')||empty('No faculty submissions yet.'),'span-8')}${card('Class package',`<p>Package completeness requires attendance and marks for every active subject offering.</p><div class="actions"><button class="btn" id="makePackage">Build package</button></div>`,'span-4')}</div>`}
function studentSegments(view){return `<nav class="segmented-control" aria-label="Student academic pages">${['Profile','My Records','Attendance'].map(n=>`<a data-nav="${n}" href="${pathFor(n)}" class="${view===n?'active':''}" ${view===n?'aria-current="page"':''}>${n}</a>`).join('')}</nav>`}
function studentView(view){const p=state.studentProfile||{},history=state.semesterHistory||[],totals=state.internalTotals||[],attendance=(state.attendanceBySemester||[]).map(a=>`<div class="row"><div class="row-main"><strong>Semester ${a.semester_no} · ${esc(a.observed_rate??'—')}% observed presence</strong><small>${a.attended} attended · ${a.absent} absent · ${a.excused} excused · ${a.recorded} finalized entries</small></div></div>`).join('')||empty('No finalized attendance entries.'),months=(state.attendanceByMonth||[]).map(a=>`<div class="row"><div class="row-main"><strong>${esc(a.month)} · ${esc(a.observed_rate??'—')}%</strong><small>${a.attended} attended · ${a.absent} absent · ${a.excused} excused</small></div></div>`).join('')||empty('No monthly trend yet.');if(view==='Profile')return header('My student profile','Your programme identity and semester history, linked to your own student account.')+`<div class="grid">${card('Academic identity',`<div class="row"><div class="row-main"><strong>${esc(p.legal_name||state.user.name)}</strong><small>Register number · ${esc(p.register_number||'—')}</small></div></div><div class="row"><div class="row-main"><strong>${esc(p.program_code||'—')} · ${esc(p.program_name||'Programme not assigned')}</strong><small>${esc(p.department_name||'')} · Scheme ${esc(p.scheme_code||'—')} v${esc(p.version_code||'—')}</small></div></div><div class="row"><div class="row-main"><strong>Intake ${esc(p.intake_code||'—')}</strong><small>Current semester ${p.current_semester?`S${p.current_semester}`:'not enrolled'}${p.current_class?' · '+esc(p.current_class):''}</small></div></div>`,'span-5')}${card('Semester history',history.map(h=>`<div class="row"><div class="row-main"><strong>S${h.semester_no} · ${esc(h.name)}</strong><small>${esc(h.academic_year||'Not started')}${h.class_name?' · '+esc(h.class_name):''}</small></div>${badge(h.enrollment_status||'PLANNED')}</div>`).join('')||empty('No programme semester history.'),'span-7')}</div>`;if(view==='Attendance')return header('Attendance trends','Finalized classroom records only. PRESENT and LATE count as attended; EXCUSED entries are excluded from the observed-rate denominator. Additional activity sessions are not included.')+`<div class="grid">${card('Observed rate by semester',attendance,'span-6')}${card('Monthly observed trend',months,'span-6')}${card('Recent attendance entries',(state.attendance||[]).map(a=>`<div class="row"><div class="row-main"><strong>${esc(a.subject_title)} · ${esc(a.session_date)}</strong><small>${esc(a.duration_minutes)} minutes · ${badge(a.record_status)}</small></div>${badge(a.status)}</div>`).join('')||empty('No attendance sessions are available.'),'span-12')}</div>`;if(view==='My Records')return header('My academic records','Marks are shown with their approval state. Weighted internal totals below include only HOD-approved marks.')+studentSegments(view)+`<div class="grid">${card('Approved weighted internal totals',totals.map(m=>`<div class="row"><div class="row-main"><strong>S${m.semester_no} · ${esc(m.subject_code)} · ${esc(m.subject_title)}</strong><small>Scheme-weighted internal total</small></div><strong>${esc(Number(m.weighted_total||0).toFixed(2))} / 100</strong></div>`).join('')||empty('No approved internal marks yet.'),'span-12')}${card('Subject records',(state.records||[]).map(r=>`<div class="row"><div class="row-main"><strong>Semester ${r.semester_no} · ${esc(r.subject_code)} ${esc(r.subject_title)}</strong><small>${esc(r.record_kind)} · Revision ${r.revision_no}</small></div>${badge(r.status==='APPROVED'?'FINAL':'PROVISIONAL')}</div>`).join('')||empty('No records are available yet.'),'span-6')}${card('Mark components',(state.marks||[]).map(m=>`<div class="row"><div class="row-main"><strong>${esc(m.subject_title)} · ${esc(m.component)}</strong><small>${esc(m.status==='APPROVED'?'Final':'Provisional')} · Semester ${m.semester_no}</small></div><strong>${esc(m.score)} / ${esc(m.max_score)}</strong></div>`).join('')||empty('No marks are available yet.'),'span-6')}</div>`;return empty('Page not found.')}

function wireForms(){document.querySelectorAll('form[data-action]').forEach(f=>f.addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(f),action=f.dataset.action;const body=Object.fromEntries(fd.entries());try{let url='',method='POST';if(action==='department')url='/api/admin/departments';if(action==='program'){url='/api/admin/programs';body.departmentId=Number(body.departmentId);body.durationSemesters=Number(body.durationSemesters)}if(action==='scheme'){url='/api/admin/schemes';body.programId=Number(body.programId)}if(action==='schemeVersion'){url='/api/admin/scheme-versions';body.schemeId=Number(body.schemeId)}if(action==='schemeSubject'){url='/api/admin/scheme-subjects';body.semesterId=Number(body.semesterId);body.subjectId=Number(body.subjectId)}if(action==='component'){url='/api/admin/assessment-components';body.schemeSubjectId=Number(body.schemeSubjectId);body.maxScore=Number(body.maxScore);body.weight=Number(body.weight);body.sortOrder=Number(body.sortOrder)}if(action==='academicYear'){url='/api/admin/academic-years'}if(action==='admissionCategory'){url='/api/admin/admission-categories'}if(action==='intake'){url='/api/admin/intakes';body.programId=Number(body.programId);body.schemeVersionId=Number(body.schemeVersionId);body.categoryId=Number(body.categoryId);body.academicYearId=Number(body.academicYearId);body.admissionOpen=fd.has('admissionOpen')}if(action==='classGroup'){url='/api/admin/class-groups';body.semesterId=Number(body.semesterId);body.academicYearId=Number(body.academicYearId)}if(action==='user'){url='/api/admin/users';body.departmentId=Number(body.departmentId)}if(action==='admission'){url='/api/tutor/students'}if(action==='offering'){url='/api/hod/offerings';body.classGroupId=Number(body.classGroupId);body.schemeSubjectId=Number(body.schemeSubjectId);body.staffId=Number(body.staffId)}if(action==='classTutor'){url='/api/hod/tutors';body.classGroupId=Number(body.classGroupId);body.staffId=Number(body.staffId)}if(action==='password'){url='/api/auth/password';if(body.newPassword!==body.confirmPassword)throw new Error('New password and confirmation do not match.')}if(action==='studentCorrection'){url=`/api/admin/students/${Number(body.studentId)}/correction`;delete body.studentId}if(action==='subject'){url='/api/admin/subjects';body.departmentId=Number(body.departmentId);body.credits=Number(body.credits)}if(action==='appoint'){url='/api/principal/department-heads';body.departmentId=Number(body.departmentId);body.staffId=Number(body.staffId)}if(action==='progression'){url='/api/tutor/progression';body.enrollmentId=Number(body.enrollmentId);body.targetSemesterId=Number(body.targetSemesterId)}if(action==='activity'){body.enrollmentIds=fd.getAll('enrollmentIds').map(Number);body.minutes=Number(body.minutes);url='/api/activity'}const result=await api(url,{method,body:JSON.stringify(body)});if(result.oneTime)alert(`One-time login details\nUsername: ${result.username}\nTemporary password: ${result.temporaryPassword}\nShare privately and require a password change.`);toast('Saved successfully.');await reloadState();}catch(err){toast(err.message,true)}}));
 document.querySelectorAll('[data-publish-scheme]').forEach(b=>b.onclick=async()=>{try{await api(`/api/admin/scheme-versions/${b.dataset.publishScheme}/publish`,{method:'POST',body:'{}'});toast('Scheme version published.');await reloadState()}catch(e){toast(e.message,true)}});
 document.querySelectorAll('[data-intake-open]').forEach(b=>b.onclick=async()=>{try{await api(`/api/admin/intakes/${b.dataset.intakeOpen}/admissions`,{method:'POST',body:JSON.stringify({admissionOpen:b.dataset.open==='true'})});toast('Admission window updated.');await reloadState()}catch(e){toast(e.message,true)}});
 document.querySelectorAll('[data-entity-status]').forEach(b=>b.onclick=async()=>{const routes={department:'/api/admin/departments',subject:'/api/admin/subjects',user:'/api/admin/users'},base=routes[b.dataset.entityStatus];if(!base)return;try{await api(`${base}/${b.dataset.id}/status`,{method:'POST',body:JSON.stringify({status:b.dataset.nextStatus})});toast('Status updated.');await reloadState()}catch(e){toast(e.message,true)}});
 document.querySelectorAll('[data-decision]').forEach(b=>b.onclick=async()=>{let reason='';if(b.dataset.decision==='return'){reason=prompt('Reason for return (required):')||'';if(reason.length<4)return toast('A return reason is required.',true)}try{await api(`/api/hod/items/${b.dataset.id}/decision`,{method:'POST',body:JSON.stringify({decision:b.dataset.decision==='approve'?'APPROVE':'RETURN',reason})});toast('Decision recorded.');await reloadState()}catch(e){toast(e.message,true)}});
 document.querySelectorAll('[data-review]').forEach(b=>b.onclick=async()=>{let reason='';if(b.dataset.review==='return'){reason=prompt('Reason for return (required):')||'';if(reason.length<4)return toast('A return reason is required.',true)}try{await api(`/api/tutor/batches/${b.dataset.id}/review`,{method:'POST',body:JSON.stringify({decision:b.dataset.review==='accept'?'ACCEPT':'RETURN',reason})});toast('Tutor review saved.');await reloadState()}catch(e){toast(e.message,true)}});
 document.querySelectorAll('[data-submit-batch]').forEach(b=>b.onclick=async()=>{try{await api(`/api/faculty/batches/${b.dataset.submitBatch}/submit`,{method:'POST',body:'{}'});toast('Submitted to tutor.');await reloadState()}catch(e){toast(e.message,true)}});
 document.querySelectorAll('[data-progress]').forEach(b=>b.onclick=async()=>{let reason='';if(b.dataset.progress==='return'){reason=prompt('Reason for return/denial (required):')||'';if(reason.length<4)return toast('A reason is required.',true)}const sel=document.querySelector(`[data-target-class=\"${b.dataset.id}\"]`);try{await api(`/api/hod/progression/${b.dataset.id}/decision`,{method:'POST',body:JSON.stringify({decision:b.dataset.progress==='approve'?'APPROVE':'RETURN',reason,targetClassGroupId:sel?Number(sel.value):null})});toast('Progression decision recorded.');await reloadState()}catch(e){toast(e.message,true)}});
 document.querySelectorAll('[data-faculty]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await openEntryForm(Number(b.dataset.offer),b.dataset.faculty)}catch(e){toast(e.message,true)}finally{b.disabled=false}});
 document.querySelectorAll('[data-mark-preview]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const d=await api(`/api/offerings/${b.dataset.markPreview}/mark-preview`);const dialog=document.createElement('dialog');dialog.className='preview-dialog';dialog.setAttribute('aria-labelledby','previewTitle');const cols=d.components.map(c=>`<th>${esc(c.name)}<small>weight ${Math.round(Number(c.weight)*100)}%</small></th>`).join('');const rows=d.items.map(x=>`<tr><td>${esc(x.registerNumber)}</td><td>${esc(x.name)}</td>${x.components.map(c=>`<td>${c.score===null?'Not entered':`${esc(c.score)} / ${esc(c.maxScore)}`}</td>`).join('')}<td><strong>${x.weightedTotal===null?'—':`${esc(x.weightedTotal)} / 100`}</strong><small>${x.enteredComponents}/${x.componentCount} components entered</small></td></tr>`).join('');dialog.innerHTML=`<div class="preview-head"><div><h2 id="previewTitle">${esc(d.offering.subjectCode)} · ${esc(d.offering.subjectTitle)}</h2><p>${esc(d.offering.className)} · Semester ${d.offering.semesterNo} · ${d.batch?`Revision ${d.batch.revisionNo} · ${esc(d.batch.status.replaceAll('_',' '))}`:'No marks batch yet'}</p><small>Weighted total normalizes each entered score by its component maximum and configured scheme weight. Missing components contribute zero; shown for preview only.</small></div><button class="btn secondary" type="button" data-close-preview>Close</button></div><div class="table-scroll"><table><thead><tr><th>Register no.</th><th>Student</th>${cols}<th>Weighted total</th></tr></thead><tbody>${rows||`<tr><td colspan="${3+d.components.length}">No active students are enrolled in this class.</td></tr>`}</tbody></table></div>`;document.body.append(dialog);dialog.querySelector('[data-close-preview]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{document.body.classList.remove('modal-open');dialog.remove()},{once:true});document.body.classList.add('modal-open');dialog.showModal()}catch(e){toast(e.message,true)}finally{b.disabled=false}});
 const pkg=document.getElementById('makePackage');if(pkg)pkg.onclick=async()=>{try{const result=await api('/api/tutor/packages',{method:'POST',body:'{}'});await api(`/api/tutor/packages/${result.id}/submit`,{method:'POST',body:'{}'});toast('Complete package submitted to HOD.');await reloadState()}catch(e){toast(e.message,true)}};
 if(role()==='INSTITUTION_ADMIN'&&adminCtrl){adminCtrl.wireEvents();}
 if(role()==='PRINCIPAL'&&principalCtrl){principalCtrl.wireEvents();}
 if(role()==='DEPARTMENT_HEAD'&&hodCtrl){hodCtrl.wireEvents();}
 if((role()==='FACULTY'||role()==='CLASS_TUTOR')&&facultyCtrl){facultyCtrl.wireEvents();}
 if(role()==='STUDENT'&&studentCtrl){studentCtrl.wireEvents();}
}
async function openEntryForm(offeringId,kind){const offer=state.offerings.find(o=>o.offering_id===offeringId);if(!offer)return;const roster=await api(`/api/classes/${offer.class_group_id}/roster`);const components=kind==='marks'?await api(`/api/offerings/${offeringId}/components`):{items:[]};const main=document.querySelector('.content');const title=kind==='attendance'?'New attendance session':'New assessment marks';const entries=roster.items.map(s=>kind==='attendance'?`<div class="row"><div class="row-main"><strong>${esc(s.legal_name)}</strong><small>${esc(s.register_number)}</small></div><select data-enrollment="${s.enrollment_id}" aria-label="Attendance for ${esc(s.legal_name)}"><option>PRESENT</option><option>ABSENT</option><option>LATE</option><option>EXCUSED</option></select></div>`:`<div class="row"><div class="row-main"><strong>${esc(s.legal_name)}</strong><small>${esc(s.register_number)}</small></div><select data-enrollment="${s.enrollment_id}" data-component aria-label="Assessment component for ${esc(s.legal_name)}">${components.items.map(c=>`<option value="${c.id}" data-max="${c.max_score}">${esc(c.name)} · max ${c.max_score}</option>`).join('')}</select><input data-score="${s.enrollment_id}" type="number" min="0" step="0.5" value="0" aria-label="Mark for ${esc(s.legal_name)}"></div>`).join('');main.insertAdjacentHTML('beforeend',`<dialog class="modal-sheet" id="entryModal" aria-labelledby="entryTitle"><div class="modal-sheet-inner"><div class="sheet-header"><div><h2 id="entryTitle">${title} — ${esc(offer.subject_code)}</h2><p>${esc(offer.class_name)} · Semester ${esc(offer.semester_no)}</p></div><button class="btn secondary" id="closeEntry" type="button">Close</button></div><form id="entryForm"><div class="field"><label for="entryDate">Date</label><input id="entryDate" type="date" name="sessionDate" value="${new Date().toISOString().slice(0,10)}" ${kind==='attendance'?'required':'hidden'}></div>${kind==='attendance'?'<div class="form two entry-fields"><div class="field"><label for="entryPeriod">Period</label><input id="entryPeriod" name="periodNo" type="number" value="1" min="1" max="12" required></div><div class="field"><label for="entryMinutes">Duration (minutes)</label><input id="entryMinutes" name="durationMinutes" type="number" value="60" min="1" max="360" required></div></div>':''}<div class="entry-list">${entries||empty('No students in this class.')}</div><button class="btn entry-save" type="submit">Save draft</button></form></div></dialog>`);const dialog=document.getElementById('entryModal');document.getElementById('closeEntry').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{document.body.classList.remove('modal-open');dialog.remove()},{once:true});dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});document.body.classList.add('modal-open');dialog.showModal();document.getElementById('entryForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,items=kind==='attendance'?[...f.querySelectorAll('[data-enrollment]')].map(x=>({enrollmentId:Number(x.dataset.enrollment),status:x.value})):[...f.querySelectorAll('[data-score]')].map(x=>({enrollmentId:Number(x.dataset.score),componentId:Number(f.querySelector(`[data-enrollment="${x.dataset.score}"]`).value),score:Number(x.value)}));const body={offeringId,kind:kind==='attendance'?'ATTENDANCE':'MARKS',entries:items};if(kind==='attendance'){body.sessionDate=f.sessionDate.value;body.periodNo=Number(f.periodNo.value);body.durationMinutes=Number(f.durationMinutes.value)}const submit=f.querySelector('[type=submit]');submit.disabled=true;try{await api('/api/faculty/batches',{method:'POST',body:JSON.stringify(body)});toast('Draft saved.');dialog.close();await reloadState()}catch(err){toast(err.message,true);submit.disabled=false}}}
async function reloadState(){state=await api('/api/workspace');render()}
window.addEventListener('popstate',()=>{if(state)load();else loginView()});
window.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  const studentBackdrop=document.querySelector('#syllabusBackdrop, #dayBackdrop');
  if(studentBackdrop){studentBackdrop.querySelector('.bento-btn-primary, [data-close], button')?.click();return;}
  const openDialogs=Array.from(document.querySelectorAll('dialog[open], .modal-sheet.open'));
  if(openDialogs.length>0){
    const topDialog=openDialogs[openDialogs.length-1];
    const closeBtn=topDialog.querySelector('[data-close-sheet], [data-close-preview], #closeEntry, .drawer-close, button.close, [aria-label="Close"], .btn.secondary');
    if(closeBtn)closeBtn.click();
    else if(typeof topDialog.close==='function')topDialog.close();
    else topDialog.removeAttribute('open');
    return;
  }
  const openDrawer=document.querySelector('.slide-over-drawer.open, .slide-drawer, aside.open');
  if(openDrawer){
    const closeBtn=openDrawer.querySelector('#closeDrawerBtn, #drawerDismissBtn, #closeSyllabusBtn, #closePackageBtn, #closeInspectBtn, .drawer-close, [aria-label="Close"]');
    if(closeBtn)closeBtn.click();
    else document.querySelector('.slide-over-backdrop.open, .drawer-scrim')?.click();
    return;
  }
  closeDrawer();
});
document.addEventListener('click',e=>{
  if(e.target&&e.target.tagName==='DIALOG'&&e.target.hasAttribute('open')){
    const inner=e.target.querySelector('.modal-sheet-inner, .table-scroll');
    if(inner){
      const r=inner.getBoundingClientRect();
      const inside=e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
      if(!inside){
        const closeBtn=e.target.querySelector('[data-close-sheet], [data-close-preview], #closeEntry, .drawer-close, [aria-label="Close"], .btn.secondary');
        if(closeBtn)closeBtn.click();
        else if(typeof e.target.close==='function')e.target.close();
      }
    }
  }
});
window.matchMedia('(max-width:700px)').addEventListener?.('change',()=>setDrawer(false));
if ('serviceWorker' in navigator) {
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (isLocal) {
    navigator.serviceWorker.getRegistrations().then(registrations => {
      for (const reg of registrations) reg.unregister().catch(() => {});
    }).catch(() => {});
    if ('caches' in window) {
      caches.keys().then(names => {
        for (const name of names) caches.delete(name).catch(() => {});
      }).catch(() => {});
    }
  } else if (location.protocol === 'https:') {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  }
}
load();
