<!-- © 2026 Dtwo, Inc. -->

# HTML template (reference)

```html
<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>{TITLE}</title>
<style>
  @page { size: Letter; margin: 0; }
  :root{ --ink:#081B2E; --blue:#02329F; --blue2:#344FA0; --coral:#EA5D4C;
    --mist:#EDF0F5; --muted:#5A6B7E; --line:#DCE2EA; }
  *{ box-sizing:border-box; margin:0; padding:0; }
  html,body{ -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  body{ font-family:"Carlito","Liberation Sans","Helvetica Neue",Arial,sans-serif; color:var(--ink); font-size:10pt; line-height:1.45; }
  .page{ width:8.5in; height:11in; position:relative; overflow:hidden; background:#fff; }
  .mast{ background:var(--ink); color:#fff; padding:.4in .68in .34in; position:relative; }
  .rule-top{ position:absolute; top:0; left:0; right:0; height:6px;
    background:linear-gradient(90deg,var(--blue) 0%,var(--blue2) 45%,var(--coral) 100%); }
  .mast-head{ display:flex; justify-content:space-between; align-items:baseline; }
  .lockup{ display:flex; align-items:center; gap:12px; }
  .lockup img{ width:33px; height:35px; display:block; }
  .wordmark{ font-size:13pt; font-weight:700; letter-spacing:.15em; text-transform:uppercase; }
  .wordmark span{ color:var(--coral); }
  .mast-head .tag{ font-size:8pt; letter-spacing:.2em; text-transform:uppercase; color:#8FA6C4; font-weight:700; }
  h1{ margin-top:.16in; font-size:29pt; line-height:1.05; letter-spacing:-.025em; font-weight:700; }
  h1 .accent{ color:#9FC0FF; }
  .mast p{ margin-top:.13in; font-size:10.8pt; line-height:1.5; color:#C3D3E6; max-width:6.6in; }
  .body{ padding:.34in .68in 0; }
  .sec{ margin-top:.32in; } .sec:first-child{ margin-top:0; }
  .kicker{ font-size:8pt; letter-spacing:.2em; text-transform:uppercase; color:var(--blue);
    font-weight:700; display:flex; align-items:center; gap:10px; }
  .kicker::after{ content:""; flex:1; height:1px; background:var(--line); }
  .systems{ display:flex; flex-wrap:wrap; gap:13px; margin-top:.22in; }
  .sys{ flex:1; border:1px solid var(--line); border-radius:11px; padding:15px 14px 16px; }
  .sys .bar{ width:30px; height:4px; border-radius:2px; }
  .sys h3{ font-size:11.5pt; margin-top:11px; letter-spacing:-.01em; }
  .sys .role{ font-size:8.4pt; color:var(--blue); text-transform:uppercase; letter-spacing:.08em; font-weight:700; margin-top:2px; }
  .sys p{ font-size:9pt; color:var(--muted); margin-top:8px; line-height:1.5; }
  .steps{ display:flex; gap:13px; margin-top:.22in; }
  .step{ flex:1; background:var(--mist); border-radius:11px; padding:15px 14px 16px; }
  .step .n{ width:23px; height:23px; border-radius:50%; background:var(--ink); color:#fff;
    display:flex; align-items:center; justify-content:center; font-size:9.5pt; font-weight:700; }
  .step h3{ font-size:11pt; margin-top:10px; }
  .step p{ font-size:9pt; color:var(--muted); margin-top:6px; line-height:1.5; }
  .step p strong{ color:var(--ink); font-weight:700; }
  .step code{ font-family:"Liberation Mono",Menlo,Consolas,monospace; font-size:8.1pt; color:var(--blue);
    background:#fff; border:1px solid #D6E1F7; padding:6px 8px; border-radius:5px;
    display:block; margin-top:8px; overflow-wrap:break-word; line-height:1.5;
    white-space:pre-wrap; }  /* pre-wrap keeps JSON indentation and still wraps long URLs */
  .urlbar{ margin-top:.14in; display:flex; align-items:center; gap:14px;
    border:1px solid #D6E1F7; background:#F4F7FD; border-radius:9px; padding:11px 15px; }
  .urlbar .lbl{ font-size:8pt; letter-spacing:.14em; text-transform:uppercase; color:var(--muted); font-weight:700; white-space:nowrap; }
  .urlbar .val{ font-family:"Liberation Mono",Menlo,Consolas,monospace; font-size:10pt; color:var(--blue); font-weight:700; }
  .note{ font-size:8.5pt; color:var(--muted); margin-top:9px; line-height:1.45; }
  .ex{ display:flex; gap:14px; margin-top:.22in; }
  .exq{ flex:1; border-left:3px solid var(--coral); padding:2px 0 2px 12px; }
  .exq p{ font-size:9.4pt; line-height:1.48; }
  .exq .m{ font-size:7.9pt; letter-spacing:.09em; text-transform:uppercase; color:var(--muted); font-weight:700; margin-top:6px; }
  .foot{ position:absolute; left:.68in; right:.68in; bottom:.34in; border-top:1px solid var(--line);
    padding-top:10px; display:flex; font-size:8.5pt; color:#93A3B5; }
  .foot .right{ display:flex; align-items:center; gap:8px; }
  .foot .right img{ width:15px; height:16px; display:block; opacity:.85; }
  .foot a{ color:var(--blue); text-decoration:none; font-weight:700; }
</style></head>
<body><section class="page">
  <div class="mast">
    <div class="rule-top"></div>
    <div class="mast-head">
      <div class="lockup"><img src="{LOGO_WHITE}" alt="Dtwo"><div class="wordmark">Dtwo<span>.</span></div></div>
      <div class="tag">Getting started</div>
    </div>
    <h1>Give {CLIENT}<br><span class="accent">secure access to your work tools.</span></h1>
    <p>{OPENING}</p>
  </div>
  <div class="body">
    <div class="sec">
      <div class="kicker">What's in the package</div>
      <div class="systems">{SYSTEM_CARDS}</div>
    </div>
    <div class="sec">
      <div class="kicker">Setup instructions</div>
      <div class="steps">{STEP_CARDS}</div>
      {URL_BAR}
      {NOTE}
    </div>
    <div class="sec">
      <div class="kicker">How to use it</div>
      <div class="ex">{EXAMPLES}</div>
    </div>
  </div>
  <div class="foot"><span class="right"><img src="{LOGO_BLUE}" alt=""><a href="https://docs.dtwo.ai">docs.dtwo.ai</a></span></div>
</section></body></html>
```

Set the `<title>` to the client-specific headline. If `pikepdf` or `exiftool` is available, set the PDF metadata
title to match; skip it silently if neither is installed.
