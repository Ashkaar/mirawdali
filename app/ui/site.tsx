"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Archive, Category, Contribution, Kind, Member, Profile } from "@/lib/archive";
import { authAction, submitContribution, updateProfile } from "@/app/actions";
import { translate, type Language, type Translate } from "./copy";
import Tree, { memberName, photoUrl } from "./tree";
import Preferences from "./preferences";
import PhotoCrop from "./photo-crop";
import Home from "./home";
import HowTo from "./howto";

const views = ["home","tree","gallery","blog","howto"] as const;
const tabs = ["home","tree","gallery","blog","howto"] as const;
const categories = ["memories","history","news"] as const;
const tabIcons: Record<string, ReactNode> = {
  home: <><path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h4.5v-5.5h3V20H18V9.5"/></>,
  howto: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><path d="M12 17.2v.1"/></>,
  tree: <><circle cx="12" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M12 7.5V12M6 16.5V12h12v4.5"/></>,
  gallery: <><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5.5-5 4 3.5 3-2.5L21 18"/></>,
  blog: <><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h7"/></>,
};
type View = typeof views[number];
type AuthMode = "login" | "signup" | "reset" | "newPassword" | "checkEmail";
type Panel = { type: "account" | "privacy" | "submissions" | "profile" } |
  { type: "auth"; mode: AuthMode; email?: string; notice?: string } | { type: "member"; member: Member } |
  { type: "entry"; entry: Contribution } |
  { type: "contribute"; kind: Kind; member?: Member };
type Result = { error?: string; success?: string; email?: string };

function Dialog({ title, close, children, t }: { title: string; close: () => void; children: ReactNode; t: Translate }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return <dialog ref={dialog} aria-labelledby="dialog-title" onClose={close}>
    <div className="dialog-head"><h2 id="dialog-title" dir="auto">{title}</h2><button className="icon" onClick={close}>{t("close")}</button></div>
    <div className="dialog-body">{children}</div>
  </dialog>;
}

/** Round profile photo, falling back to the first initial if there is none or it fails to load. */
function Avatar({ profile, large }: { profile: Profile | null; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const className = "avatar" + (large ? " large" : "");
  useEffect(() => setFailed(false), [profile?.avatar]);
  return profile?.avatar && !failed
    ? <img className={className} src={profile.avatar} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : <span className={className} aria-hidden="true">{Array.from(profile?.firstName ?? "?")[0]?.toUpperCase()}</span>;
}

/** Signed-in user's first name and round photo, opening a menu of account options. */
function AccountMenu({ profile, children, label }: { profile: Profile; children: ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return <div className="account-menu" ref={root}>
    <button className="profile-button" aria-haspopup="menu" aria-expanded={open} aria-label={label + " · " + profile.firstName} onClick={() => setOpen(!open)}>
      <Avatar profile={profile} />
      <span className="first-name">{profile.firstName}</span>
      <svg className="chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg>
    </button>
    {open && <div className="menu" role="menu" onClick={() => setOpen(false)}>{children}</div>}
  </div>;
}

/** Google's standard multicolour "G", used on the sign-in button as Google's branding guidelines require. */
function GoogleLogo() {
  return <svg className="google-logo" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
  </svg>;
}

/** Shown after signing up: where the email went, a resend button with a one-minute cooldown, and spam-folder advice. */
function CheckEmail({ email, notice, t, busy, resend, back }: {
  email: string; notice?: string; t: Translate; busy: boolean; resend: (event: FormEvent<HTMLFormElement>) => void; back: () => void;
}) {
  const [wait, setWait] = useState(60);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);
  return <div className="auth check-email">
    <svg className="check-email-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/></svg>
    <h3>{t("checkEmailTitle")}</h3>
    <p>{t(notice === "emailNotConfirmed" ? "confirmFirst" : "checkEmailBody")} <strong dir="ltr">{email}</strong></p>
    <p className="hint">{t("checkSpam")}</p>
    <form onSubmit={event => { resend(event); setWait(60); }}>
      <input type="hidden" name="mode" value="resend" /><input type="hidden" name="email" value={email} />
      <button className="outline auth-submit" disabled={busy || wait > 0}>{wait > 0 ? t("resendIn").replace("{s}", String(wait)) : t("resendEmail")}</button>
    </form>
    <button className="plain auth-back" onClick={back}>← {t("backToSignIn")}</button>
  </div>;
}

/** Password box with a show/hide button. */
function PasswordInput({ t, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { t: Translate }) {
  const [shown, setShown] = useState(false);
  return <span className="password-field">
    <input {...props} type={shown ? "text" : "password"} />
    <button type="button" className="password-toggle" aria-label={t(shown ? "hidePassword" : "showPassword")} aria-pressed={shown} onClick={() => setShown(!shown)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">{shown
        ? <><path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c5 0 8.6 4.1 9.7 7-.4 1-1.1 2.2-2.1 3.3M6.6 6.6C4.6 7.9 3 9.9 2.3 12c1.1 2.9 4.7 7 9.7 7 1.9 0 3.6-.6 5.1-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></>
        : <><path d="M2.3 12C3.4 9.1 7 5 12 5s8.6 4.1 9.7 7c-1.1 2.9-4.7 7-9.7 7s-8.6-4.1-9.7-7z"/><circle cx="12" cy="12" r="3"/></>}</svg>
    </button>
  </span>;
}

const categoryOptions = (t: Translate) => categories.map(key => <option key={key} value={key}>{t(key)}</option>);

export default function Site({ archive, authResult }: { archive: Archive; authResult?: string }) {
  const router = useRouter();
  const [language,setLanguage] = useState<Language>("en");
  const [theme,setTheme] = useState("light");
  const [view,setView] = useState<View>("home");
  const [filter,setFilter] = useState<Category | "all">("all");
  const [panel,setPanel] = useState<Panel | null>(null);
  const [message,setMessage] = useState<Result>({});
  const [toast,setToast] = useState("");
  const [busy,setBusy] = useState(false);
  const inFlight = useRef(false);
  const nextContribution = useRef<Panel | null>(null);
  const t = translate(language);
  const canBrowse = archive.publicRead || archive.signedIn;

  useEffect(() => {
    const doc = document.documentElement;
    setLanguage(doc.lang === "ckb" ? "ckb" : "en");
    setTheme(doc.dataset.theme === "dark" ? "dark" : "light");
    const syncView = () => {
      const current = location.hash.slice(1);
      setView(views.includes(current as View) ? current as View : "home");
    };
    syncView();
    window.addEventListener("hashchange",syncView);
    return () => window.removeEventListener("hashchange",syncView);
  }, []);
  useEffect(() => {
    if (!authResult) return;
    if (authResult === "recovery" && archive.signedIn) setPanel({type:"auth",mode:"newPassword"});
    else if (authResult === "error") setToast("authError");
    else if (authResult === "ok") setToast("signedIn");
    window.history.replaceState(null,"",location.pathname+location.hash);
  }, [authResult,archive.signedIn]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""),4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function switchLanguage() {
    const next = language === "en" ? "ckb" : "en";
    setLanguage(next);
    const doc = document.documentElement;
    doc.lang = next;
    doc.dir = next === "ckb" ? "rtl" : "ltr";
    try { localStorage.setItem("mir-lang",next); } catch {}
  }
  function switchTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("mir-theme",next); } catch {}
  }
  function open(next: Panel | null) {
    setMessage({});
    setPanel(next);
  }
  function contribute(kind: Kind, member?: Member) {
    const next = {type:"contribute",kind,member} as const;
    if (archive.signedIn) open(next);
    else {
      nextContribution.current = next;
      open({type:"account"});
    }
  }
  async function perform(event: FormEvent<HTMLFormElement>, action: (data: FormData) => Promise<Result>, after?: (result: Result) => void) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = new FormData(event.currentTarget,(event.nativeEvent as SubmitEvent).submitter);
    inFlight.current = true;
    setBusy(true);
    setMessage({});
    try {
      const result = await action(form);
      setMessage(result);
      if (result.success) {
        router.refresh();
        after?.(result);
      }
    } catch {
      setMessage({error:"saveFailed"});
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const closeWithToast = (result: Result) => {
    open(null);
    setToast(result.success ?? "");
  };

  const currentKind = ({tree:"suggestion",gallery:"photo",blog:"post"} as Record<string, Kind>)[view];
  const actionLabel = {suggestion:"suggest",photo:"submitPhoto",post:"write"};
  const published = archive.published.filter(item => view === "gallery" ? item.kind === "photo" :
    item.kind === "post" && (filter === "all" || item.category === filter));

  function nameById(id: string) {
    const member = archive.members.find(item => item.id === id);
    return member ? memberName(member,language) : "";
  }
  function selectMemberOptions(exclude?: string) {
    return archive.members.filter(item => item.id !== exclude).map(item =>
      <option key={item.id} value={item.id}>{memberName(item,language)}</option>);
  }

  function authView(mode: AuthMode, panel?: { email?: string; notice?: string }): ReactNode {
    // An unconfirmed account, or one whose confirmation email was just sent, goes to the "check your email" screen.
    const run = async (data: FormData): Promise<Result> => {
      const result = await authAction(data);
      if ((result.error === "emailNotConfirmed" || result.error === "tooManyEmails") && result.email && mode !== "checkEmail") {
        open({type:"auth",mode:"checkEmail",email:result.email,notice:result.error});
        return {};
      }
      return result;
    };
    const afterAuth = (result: Result) => {
      if (result.success === "verifyEmail" && result.email) { open({type:"auth",mode:"checkEmail",email:result.email}); return; }
      if (result.success === "signedIn" && nextContribution.current) {
        open(nextContribution.current);
        nextContribution.current = null;
      } else if (result.success === "signedIn" || result.success === "passwordUpdated") closeWithToast(result);
    };
    if (mode === "checkEmail") return <CheckEmail email={panel?.email ?? ""} notice={panel?.notice} t={t} busy={busy}
      resend={event => perform(event,authAction)} back={() => open({type:"auth",mode:"login"})} />;
    const emailForm = <form className="auth-form" onSubmit={event => perform(event,run,afterAuth)}>
      <input type="hidden" name="mode" value={mode} />
      {mode === "signup" && <label>{t("firstName")}<input name="first_name" dir="auto" maxLength={40} required autoComplete="given-name" /></label>}
      {mode !== "newPassword" && <label>{t("email")}<input type="email" name="email" autoComplete="email" maxLength={254} required /></label>}
      {mode !== "reset" && <label><span className="label-row">{t("secret")}
          {mode === "login" && <button type="button" className="plain" onClick={() => open({type:"auth",mode:"reset"})}>{t("forgotPassword")}</button>}</span>
        <PasswordInput t={t} name="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "login" ? undefined : 8} maxLength={100} required />
        {mode !== "login" && <small>{t("passwordHint")}</small>}</label>}
      <button className="primary auth-submit" disabled={busy}>{t(mode === "reset" ? "sendResetLink" : mode)}</button>
    </form>;
    if (mode === "reset" || mode === "newPassword") return <div className="auth">
      <p className="hint">{t(mode === "reset" ? "resetHint" : "newPasswordHint")}</p>
      {emailForm}
      {mode === "reset" && <button className="plain auth-back" onClick={() => open({type:"auth",mode:"login"})}>← {t("backToSignIn")}</button>}
    </div>;
    return <div className="auth">
      <div className="auth-brand"><img src="/logo.svg" alt="" width={48} height={48} />
        <div><strong>{t("title")}</strong><span>{t(mode === "signup" ? "signupSubtitle" : "loginSubtitle")}</span></div></div>
      <div className="auth-tabs" role="tablist">
        {(["login","signup"] as const).map(tab => <button key={tab} role="tab" aria-selected={mode === tab} onClick={() => open({type:"auth",mode:tab})}>{t(tab)}</button>)}
      </div>
      <form action={async data => { const result = await authAction(data); setMessage(result); }}>
        <input type="hidden" name="mode" value="google" />
        <button className="google-button"><GoogleLogo /><span>{t(mode === "signup" ? "googleSignup" : "googleLogin")}</span></button>
      </form>
      <div className="auth-divider"><span>{t("or")}</span></div>
      {emailForm}
      <p className="auth-foot">{t("newHere")} <button className="plain" onClick={() => { open(null); go("howto"); }}>{t("seeHowItWorks")}</button></p>
    </div>;
  }

  function renderPanel(active: Panel): { title: string; content: ReactNode } {
    if (active.type === "privacy") return {title:t("privacy"),content:<><p>{t("privacyBody")}</p><p>{t("privacyGoogle")}</p></>};
    if (active.type === "account") return {
      title:t(archive.signedIn ? "account" : "login"),
      content: !archive.configured ? <p>{t("unavailable")}</p> : !archive.signedIn ? authView("login") : <div className="choices">
        {archive.admin && <a className="primary" href="/admin">{t("manage")}</a>}
        <button className="outline" onClick={() => open({type:"submissions"})}>{t("status")}</button>
        <form onSubmit={event => perform(event,authAction,closeWithToast)}><input type="hidden" name="mode" value="logout" /><button className="outline" disabled={busy}>{t("logout")}</button></form>
      </div>
    };
    if (active.type === "profile") {
      const profile = archive.profile;
      return {title:t("profile"),content:<form onSubmit={event => perform(event,updateProfile,closeWithToast)}>
        <label>{t("firstName")}<input name="first_name" dir="auto" maxLength={40} required defaultValue={profile?.firstName ?? ""} autoComplete="given-name" /></label>
        <PhotoCrop name="photo" label={t("profilePhoto")} hint={t("photoLimit")} round t={t}
          current={<Avatar profile={profile ?? null} large />} />
        {profile?.avatarPath && <label className="check"><input type="checkbox" name="remove_photo" value="true" />{t("removePhoto")}</label>}
        <button className="primary" disabled={busy}>{t("save")}</button>
      </form>};
    }
    if (active.type === "auth") return { title:t(active.mode), content: authView(active.mode, active) };
    if (active.type === "contribute") return {
      title:t(actionLabel[active.kind]),
      content:<form onSubmit={event => perform(event,submitContribution,closeWithToast)}>
        <input type="hidden" name="kind" value={active.kind} />
        <label>{t("postTitle")}<input name="title" maxLength={150} required /></label>
        {active.kind === "post" && <label>{t("category")}<select name="category" defaultValue={filter === "all" ? "memories" : filter}>{categoryOptions(t)}</select></label>}
        {active.kind === "suggestion" && <label>{t("related")} · {t("optional")}<select name="member" defaultValue={active.member?.id ?? ""}><option value="">{t("none")}</option>{selectMemberOptions()}</select></label>}
        {active.kind === "photo" && <label>{t("selectFile")}<input type="file" name="image" accept="image/jpeg,image/png,image/webp" required /><small>{t("photoLimit")}</small></label>}
        <label>{t(active.kind === "photo" ? "description" : "details")}<textarea name="body" maxLength={12000} required={active.kind !== "photo"} /></label>
        <button className="primary" disabled={busy}>{t("send")}</button>
        <p className="hint form-help">{t("notSure")} <button type="button" className="plain" onClick={() => { open(null); go("howto"); }}>{t("readGuide")}</button></p>
      </form>
    };
    if (active.type === "entry") return {
      title:active.entry.title,
      content:<>
        {active.entry.image_path && <img className="gallery-image" src={photoUrl(active.entry.image_path)} alt={active.entry.title} />}
        {active.entry.category && <p className="hint">{t(active.entry.category)}</p>}
        {active.entry.body && <p className="entry-body" dir="auto">{active.entry.body}</p>}
      </>
    };
    if (active.type === "member") {
      const m = active.member;
      const relationships = [
        ["parent",archive.parents.filter(edge => edge.child_id === m.id).map(edge => edge.parent_id)],
        ["children",archive.parents.filter(edge => edge.parent_id === m.id).map(edge => edge.child_id)],
        ["partnerField",archive.partners.filter(edge => edge.first_id === m.id || edge.second_id === m.id).map(edge => edge.first_id === m.id ? edge.second_id : edge.first_id)],
      ] as const;
      return {title:memberName(m,language),content:<>
        {m.photo_path && <img className="gallery-image" src={photoUrl(m.photo_path)} alt={memberName(m,language)} />}
        <p>{[t(m.gender),m.birth_year && t("born")+" "+m.birth_year,m.death_year && t("deceased")+" "+m.death_year].filter(Boolean).join(" · ")}</p>
        {relationships.map(([label,ids]) => ids.length > 0 && <p key={label}><strong>{t(label)}</strong> · {ids.map(nameById).filter(Boolean).join(", ")}</p>)}
        <div className="choices"><button className="outline" onClick={() => contribute("suggestion",m)}>{t("suggest")}</button>
          {archive.roles.tree && <a className="primary" href={"/admin?edit="+m.id}>{t("editMember")}</a>}</div>
      </>};
    }
    return {title:t("status"),content: archive.mine.length ? <ul className="submissions">
      {archive.mine.map(entry => <li key={entry.id}><strong>{entry.title}</strong> <span>{t(entry.kind)} · {t(entry.status)}</span></li>)}
    </ul> : <p>{t("noSubmissions")}</p>};
  }

  const currentPanel = panel ? renderPanel(panel) : null;
  function go(tab: View) {
    setView(tab);
    location.hash = tab === "home" ? "" : tab;
    window.scrollTo({top: 0});
  }
  const tile = (entry: Contribution) => entry.kind === "photo" ?
    <button key={entry.id} className="tile photo-tile" onClick={() => open({type:"entry",entry})}>
      {entry.image_path && <img src={photoUrl(entry.image_path)} alt="" loading="lazy" />}
      <span className="tile-copy"><strong dir="auto">{entry.title}</strong></span>
    </button> : <button key={entry.id} className="tile post" onClick={() => open({type:"entry",entry})}>
      {entry.category && <span className="category">{t(entry.category)}</span>}<strong dir="auto">{entry.title}</strong>
      <p dir="auto">{entry.body.length > 180 ? entry.body.slice(0,180)+"…" : entry.body}</p>
    </button>;
  const navigation = (className: string) => <nav className={className} aria-label={language === "en" ? "Main navigation" : "ڕێنیشاندەری سەرەکی"}>
    {tabs.map(tab => <button key={tab} onClick={() => go(tab)} aria-current={tab === view ? "page" : undefined}><svg className="tab-icon" viewBox="0 0 24 24" aria-hidden="true">{tabIcons[tab]}</svg><span>{t(tab)}</span></button>)}
  </nav>;
  return <>
    <header className="masthead">
      <div className="top">
        <Preferences language={language} theme={theme} onLanguage={switchLanguage} onTheme={switchTheme} t={t} />
        {navigation("tabs")}
        <div className="actions account-actions">
          {archive.signedIn && archive.profile ? <AccountMenu profile={archive.profile} label={t("account")}>
            {archive.admin && <a role="menuitem" href="/admin">{t("manage")}</a>}
            <button role="menuitem" onClick={() => open({type:"submissions"})}>{t("status")}</button>
            <button role="menuitem" onClick={() => open({type:"profile"})}>{t("profile")}</button>
            <form onSubmit={event => perform(event,authAction,closeWithToast)}><input type="hidden" name="mode" value="logout" /><button role="menuitem" disabled={busy}>{t("logout")}</button></form>
          </AccountMenu> : <button className="outline" onClick={() => {nextContribution.current = null;open({type:"account"});}}>{t("login")}</button>}
        </div>
      </div>
      <section className="intro"><div><p className="eyebrow">{t("archive")}</p><h1>{t("title")}</h1><p className="credit">{t("developed")} <strong>Ashkar Rashid</strong></p></div>
        {archive.configured && !archive.failed && canBrowse && currentKind && <button className="primary" onClick={() => contribute(currentKind)}>{t(actionLabel[currentKind])}</button>}
      </section>
    </header>
    <main>{view === "howto" ? <HowTo t={t} go={go} contribute={kind => contribute(kind)} /> : archive.configured && !archive.failed && canBrowse && view === "home" ?
      <Home archive={archive} language={language} t={t} go={go} openEntry={entry => open({type:"entry",entry})} contribute={kind => contribute(kind)} /> :
      <section className="frame">
      {!archive.configured || archive.failed || !canBrowse ? <div className="bar"><div><h2>{t(view === "tree" ? "familyTree" : view)}</h2>
        <p>{t(!archive.configured ? "setup" : archive.failed ? "loadError" : "privateArchive")}</p></div>
        {archive.configured && !archive.failed && <button className="primary" onClick={() => open({type:"account"})}>{t("login")}</button>}</div> :
        view === "tree" ? <Tree archive={archive} language={language} t={t} onMember={member => open({type:"member",member})} /> : <>
          <div className="bar"><div><h2>{t(view)}</h2><p>{t(view === "blog" ? "blogHint" : "galleryHint")}</p></div></div>
          {view === "blog" && <div className="categories" role="group" aria-label={t("filter")}>
            {(["all",...categories] as const).map(category => <button key={category} className="outline" aria-pressed={category === filter} onClick={() => setFilter(category)}>{t(category)}</button>)}
          </div>}
          <div className={"content"+(view === "gallery" ? " photo-grid" : "")} aria-live="polite">{published.length ? published.map(tile) : <p className="empty-posts">{t(view === "blog" ? "noPosts" : "noPhotos")}</p>}</div>
        </>}
    </section>}</main>
    {navigation("tabs bottom-tabs")}
    <footer className="site-footer">
      <div className="footer-grid">
        <div className="footer-about">
          <span className="footer-brand"><img src="/logo.svg" alt="" width={48} height={48} /><span><strong>{t("title")}</strong><small>{t("archive")}</small></span></span>
          <p>{t("footerTagline")}</p>
          <p className="footer-credit">{t("developed")} <strong>Ashkar Rashid</strong></p>
        </div>
        <nav aria-label={t("footerExplore")}><h2>{t("footerExplore")}</h2><ul>
          {tabs.map(tab => <li key={tab}><button className="plain" onClick={() => go(tab)}>{t(tab === "tree" ? "familyTree" : tab)}</button></li>)}
        </ul></nav>
        <nav aria-label={t("footerContribute")}><h2>{t("footerContribute")}</h2><ul>
          <li><button className="plain" onClick={() => contribute("suggestion")}>{t("suggest")}</button></li>
          <li><button className="plain" onClick={() => contribute("photo")}>{t("submitPhoto")}</button></li>
          <li><button className="plain" onClick={() => contribute("post")}>{t("write")}</button></li>
          <li><button className="plain" onClick={() => open(archive.signedIn ? {type:"submissions"} : {type:"auth",mode:"signup"})}>{t(archive.signedIn ? "status" : "signup")}</button></li>
        </ul></nav>
        <nav aria-label={t("footerAbout")}><h2>{t("footerAbout")}</h2><ul>
          <li><button className="plain" onClick={() => go("home")}>{t("aboutTitle")}</button></li>
          <li><button className="plain" onClick={() => go("howto")}>{t("howTo")}</button></li>
          <li><a href="/privacy">{t("privacy")}</a></li>
          <li><button className="plain" onClick={switchLanguage} lang={language === "en" ? "ckb" : "en"}>{language === "en" ? "کوردی" : "English"}</button></li>
        </ul></nav>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} {t("title")} · میراودەلی</span>
        <span>{t("footerRights")}</span>
      </div>
    </footer>
    {currentPanel && <Dialog title={currentPanel.title} close={() => open(null)} t={t}>
      {currentPanel.content}
      {(message.error || message.success) && <p className="action-status" role={message.error ? "alert" : "status"}>{t(message.error ?? message.success ?? "")}</p>}
    </Dialog>}
    {toast && <div className="toast" role="status">{t(toast)}</div>}
  </>;
}
