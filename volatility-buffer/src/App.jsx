import { useState, useMemo, useCallback, useRef } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine, BarChart, Bar } from "recharts";

const SP500 = {
  1928:0.4381,1929:-0.0830,1930:-0.2490,1931:-0.4334,1932:-0.0819,
  1933:0.5399,1934:-0.0144,1935:0.4767,1936:0.3381,1937:-0.3503,
  1938:0.3112,1939:-0.0041,1940:-0.0978,1941:-0.1159,1942:0.2034,
  1943:0.2590,1944:0.1975,1945:0.3644,1946:-0.0807,1947:0.0571,
  1948:0.0550,1949:0.1879,1950:0.3171,1951:0.2402,1952:0.1837,
  1953:-0.0099,1954:0.5262,1955:0.3156,1956:0.0656,1957:-0.1078,
  1958:0.4336,1959:0.1196,1960:0.0047,1961:0.2689,1962:-0.0873,
  1963:0.2280,1964:0.1648,1965:0.1245,1966:-0.1006,1967:0.2398,
  1968:0.1106,1969:-0.0850,1970:0.0401,1971:0.1431,1972:0.1898,
  1973:-0.1466,1974:-0.2647,1975:0.3720,1976:0.2384,1977:-0.0718,
  1978:0.0656,1979:0.1844,1980:0.3242,1981:-0.0491,1982:0.2141,
  1983:0.2251,1984:0.0627,1985:0.3216,1986:0.1847,1987:0.0523,
  1988:0.1681,1989:0.3149,1990:-0.0317,1991:0.3055,1992:0.0766,
  1993:0.0999,1994:0.0132,1995:0.3758,1996:0.2296,1997:0.3336,
  1998:0.2858,1999:0.2104,2000:-0.0910,2001:-0.1189,2002:-0.2210,
  2003:0.2868,2004:0.1088,2005:0.0491,2006:0.1579,2007:0.0549,
  2008:-0.3700,2009:0.2646,2010:0.1506,2011:0.0211,2012:0.1600,
  2013:0.3239,2014:0.1369,2015:0.0138,2016:0.1196,2017:0.2183,
  2018:-0.0438,2019:0.3149,2020:0.1840,2021:0.2861,2022:-0.1811,
  2023:0.2629,
};

const DEFAULTS = {
  clientName: "",
  portfolioValue: 2000000,
  cashValue: 500000,
  cvGrowthRate: 0.04,
  netIncome: 150000,
  inflationRate: 0.025,
  taxRate: 0.15,
  startYear: 1973,
  years: 30,
};

function simulate(params) {
  const { portfolioValue, cashValue, cvGrowthRate, netIncome, inflationRate, taxRate, startYear, years } = params;
  const totalCapital = portfolioValue + cashValue;
  const noBufferRows = [], bufferRows = [];
  let nbPort = totalCapital, bfPort = portfolioValue, bfCV = cashValue;
  let nbIncome = netIncome, bfIncome = netIncome, prevDownYear = false;

  for (let i = 0; i < years; i++) {
    const yr = startYear + i;
    const ret = SP500[yr] !== undefined ? SP500[yr] : 0.06;
    const isDown = ret < 0;

    const nbBeg = Math.max(nbPort, 0);
    const nbGrowth = nbBeg * ret;
    const nbGross = nbBeg > 0 ? nbIncome / (1 - taxRate) : 0;
    const nbEnd = Math.max(nbBeg + nbGrowth - nbGross, 0);
    noBufferRows.push({ year: i+1, calYear: yr, ret, isDown, begPort: nbBeg, growth: nbGrowth, grossWd: nbGross, netIncome: nbBeg > 0 ? nbIncome : 0, endPort: nbEnd, active: nbBeg > 0 });
    nbPort = nbEnd;
    nbIncome *= (1 + inflationRate);

    const bfBeg = Math.max(bfPort, 0), bfBegCV = Math.max(bfCV, 0);
    const useCV = prevDownYear && bfBegCV > 0;
    const src = useCV ? "Cash Value" : "Portfolio";
    const cvGrowth = bfBegCV * cvGrowthRate;
    const cvPreWd = bfBegCV + cvGrowth;
    const portReturn = bfBeg * ret;
    const portPreWd = Math.max(bfBeg + portReturn, 0);
    let portWd = 0, cvWd = 0, netRcvd = 0;
    if (bfBeg > 0 || bfBegCV > 0) {
      netRcvd = bfIncome;
      if (useCV) { cvWd = Math.min(bfIncome, cvPreWd); portWd = 0; }
      else { portWd = bfBeg > 0 ? bfIncome / (1 - taxRate) : 0; cvWd = 0; }
    }
    const bfEndPort = Math.max(portPreWd - portWd, 0);
    const bfEndCV = Math.max(cvPreWd - cvWd, 0);
    bufferRows.push({ year: i+1, calYear: yr, ret, isDown, begPort: bfBeg, begCV: bfBegCV, src, cvGrowth, portReturn, portWd, cvWd, netIncome: netRcvd, endPort: bfEndPort, endCV: bfEndCV, active: bfBeg > 0 || bfBegCV > 0 });
    bfPort = bfEndPort; bfCV = bfEndCV;
    bfIncome *= (1 + inflationRate);
    prevDownYear = isDown;
  }
  return { noBufferRows, bufferRows };
}

const fmt$ = v => v <= 0 ? "—" : new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(v);
const fmtPct = v => `${(v*100).toFixed(1)}%`;
const fmtYrs = v => v === null ? `${DEFAULTS.years}+ yrs` : `${v} yrs`;
const yearsLasted = rows => { const i = rows.findIndex(r => !r.active); return i === -1 ? null : i; };

// ── Number Input with slider + direct text entry ──────────────────────────────
function InputField({ label, value, onChange, min, max, step, format, note }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));

  const display = format === "currency"
    ? new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(value)
    : format === "percent" ? `${(value*100).toFixed(1)}%`
    : String(value);

  const commitDraft = () => {
    setEditing(false);
    let raw = draft.replace(/[$,%\s]/g,"");
    let num = format === "percent" ? parseFloat(raw)/100 : parseInt(raw.replace(/,/g,""));
    if (!isNaN(num) && num > 0) onChange(Math.max(min, num));
  };

  return (
    <div style={{ marginBottom: "1.4rem" }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", marginBottom:"0.35rem" }}>
        <label style={{ fontSize:"0.68rem", fontWeight:700, letterSpacing:"0.09em", textTransform:"uppercase", color:"#999", fontFamily:"'DM Sans',sans-serif" }}>{label}</label>
        {editing ? (
          <input autoFocus value={draft} onChange={e => setDraft(e.target.value)}
            onBlur={commitDraft} onKeyDown={e => { if(e.key==="Enter") commitDraft(); if(e.key==="Escape") setEditing(false); }}
            style={{ fontSize:"0.95rem", fontWeight:700, fontFamily:"'DM Mono',monospace", color:"#0a0a0a", width:"110px", textAlign:"right", border:"none", borderBottom:"2px solid #0a0a0a", background:"transparent", outline:"none", padding:"0 2px" }} />
        ) : (
          <span onClick={() => { setEditing(true); setDraft(format==="percent" ? String((value*100).toFixed(1)) : String(value)); }}
            title="Click to type a value"
            style={{ fontSize:"0.95rem", fontWeight:700, fontFamily:"'DM Mono',monospace", color:"#0a0a0a", cursor:"text", borderBottom:"1px dashed #ddd", paddingBottom:"1px" }}>
            {display}
          </span>
        )}
      </div>
      <input type="range" min={min} max={max} step={step} value={Math.min(value, max)}
        onChange={e => onChange(format==="percent" ? parseFloat(e.target.value) : parseInt(e.target.value))}
        style={{
          width:"100%", height:"3px", appearance:"none", cursor:"pointer", outline:"none", borderRadius:"2px",
          background:`linear-gradient(to right,#0a0a0a 0%,#0a0a0a ${pct}%,#e0e0e0 ${pct}%,#e0e0e0 100%)`
        }} />
      {note && <div style={{ fontSize:"0.64rem", color:"#bbb", marginTop:"0.25rem", fontFamily:"'DM Sans',sans-serif" }}>{note}</div>}
      {value > max && <div style={{ fontSize:"0.64rem", color:"#f0a500", marginTop:"0.1rem", fontFamily:"'DM Sans',sans-serif" }}>★ Above slider range — value applied</div>}
    </div>
  );
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background:"#0a0a0a", color:"#fff", padding:"0.85rem 1rem", borderRadius:"4px", fontSize:"0.75rem", lineHeight:1.8, boxShadow:"0 8px 32px rgba(0,0,0,0.35)" }}>
      <div style={{ fontWeight:700, fontSize:"0.62rem", color:"#666", letterSpacing:"0.1em", textTransform:"uppercase", marginBottom:"0.3rem" }}>Year {label}</div>
      {payload.map((p,i) => (
        <div key={i} style={{ display:"flex", justifyContent:"space-between", gap:"1.5rem" }}>
          <span style={{ color:p.color }}>{p.name}</span>
          <span style={{ fontFamily:"'DM Mono',monospace", fontWeight:600 }}>{fmt$(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

function StatCard({ label, noVal, bufVal, highlight }) {
  return (
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", borderBottom:"1px solid #f0f0f0", padding:"0.9rem 0", alignItems:"center" }}>
      <div style={{ fontSize:"0.73rem", color:"#666", fontWeight:500, paddingRight:"0.5rem", fontFamily:"'DM Sans',sans-serif" }}>{label}</div>
      <div style={{ textAlign:"center", fontFamily:"'DM Mono',monospace", fontSize:highlight?"1.05rem":"0.85rem", fontWeight:highlight?800:600, color:"#cc3333", background:"#fafafa", padding:"0.35rem 0.4rem", borderRadius:"3px", margin:"0 0.2rem" }}>{noVal}</div>
      <div style={{ textAlign:"center", fontFamily:"'DM Mono',monospace", fontSize:highlight?"1.05rem":"0.85rem", fontWeight:highlight?800:600, color:"#1a6b3c", background:"#f4faf6", padding:"0.35rem 0.4rem", borderRadius:"3px", margin:"0 0.2rem" }}>{bufVal}</div>
    </div>
  );
}

function TableSection({ rows, mode }) {
  const isBuffer = mode === "buffer";
  const cols = isBuffer
    ? ["Yr","Year","S&P","Source","Beg. Portfolio","Beg. CV","Port. Return","Port. W/D","CV W/D","Net Income","End Portfolio","End CV"]
    : ["Yr","Year","S&P","Beg. Portfolio","Growth","Gross W/D","Net Income","End Portfolio"];
  return (
    <div style={{ overflowX:"auto" }}>
      <table style={{ width:"100%", borderCollapse:"collapse", minWidth: isBuffer?"900px":"620px", fontSize:"0.72rem" }}>
        <thead>
          <tr style={{ background:"#0a0a0a" }}>
            {cols.map(c => <th key={c} style={{ padding:"0.55rem 0.7rem", color:"#fff", fontWeight:600, letterSpacing:"0.05em", textAlign:"right", fontSize:"0.62rem", textTransform:"uppercase", whiteSpace:"nowrap", fontFamily:"'DM Sans',sans-serif" }}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r,i) => {
            const bg = !r.active ? "#fff5f5" : r.isDown ? "#fffdf0" : i%2===0 ? "#fff" : "#fafafa";
            const tc = !r.active ? "#ddd" : "#0a0a0a";
            const rc = r.ret < 0 ? "#cc3333" : "#1a6b3c";
            return (
              <tr key={i} style={{ background:bg }}>
                <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:tc, fontFamily:"'DM Mono',monospace" }}>{r.year}</td>
                <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:tc, fontFamily:"'DM Mono',monospace" }}>{r.calYear}</td>
                <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", fontFamily:"'DM Mono',monospace", color:rc, fontWeight:700 }}>{fmtPct(r.ret)}</td>
                {isBuffer ? <>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"center" }}>
                    <span style={{ background:r.src==="Cash Value"?"#e8f4f0":"#f0f0f0", color:r.src==="Cash Value"?"#1a6b3c":"#777", padding:"0.1rem 0.45rem", borderRadius:"2px", fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.04em", textTransform:"uppercase", fontFamily:"'DM Sans',sans-serif" }}>{r.src||"—"}</span>
                  </td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:tc, fontFamily:"'DM Mono',monospace" }}>{fmt$(r.begPort)}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:"#2E74B5", fontFamily:"'DM Mono',monospace" }}>{fmt$(r.begCV)}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", fontFamily:"'DM Mono',monospace", color:r.portReturn<0?"#cc3333":"inherit" }}>{r.portReturn!==0?fmt$(r.portReturn):"—"}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:tc, fontFamily:"'DM Mono',monospace" }}>{fmt$(r.portWd)}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:"#1a6b3c", fontFamily:"'DM Mono',monospace", fontWeight:600 }}>{fmt$(r.cvWd)}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:"#1a6b3c", fontFamily:"'DM Mono',monospace", fontWeight:700 }}>{fmt$(r.netIncome)}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", fontFamily:"'DM Mono',monospace", fontWeight:600, color:r.endPort<50000&&r.endPort>0?"#cc3333":tc }}>{fmt$(r.endPort)}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:"#2E74B5", fontFamily:"'DM Mono',monospace", fontWeight:600 }}>{fmt$(r.endCV)}</td>
                </> : <>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:tc, fontFamily:"'DM Mono',monospace" }}>{fmt$(r.begPort)}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", fontFamily:"'DM Mono',monospace", color:r.growth<0?"#cc3333":"inherit" }}>{fmt$(r.growth)}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:tc, fontFamily:"'DM Mono',monospace" }}>{fmt$(r.grossWd)}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", color:"#1a6b3c", fontFamily:"'DM Mono',monospace", fontWeight:700 }}>{fmt$(r.netIncome)}</td>
                  <td style={{ padding:"0.4rem 0.7rem", textAlign:"right", fontFamily:"'DM Mono',monospace", fontWeight:600, color:r.endPort<50000&&r.endPort>0?"#cc3333":tc }}>{fmt$(r.endPort)}</td>
                </>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function App() {
  const [params, setParams] = useState({ ...DEFAULTS });
  const [activeTab, setActiveTab] = useState("overview");
  const [tableTab, setTableTab] = useState("buffer");

  const set = useCallback((key) => (val) => setParams(p => ({ ...p, [key]: val })), []);
  const reset = useCallback(() => setParams({ ...DEFAULTS }), []);

  const { noBufferRows, bufferRows } = useMemo(() => simulate(params), [params]);

  const nbYears  = yearsLasted(noBufferRows);
  const bufYears = yearsLasted(bufferRows);
  const extraYears = (bufYears ?? params.years) - (nbYears ?? params.years);

  const chartData = useMemo(() => Array.from({ length: params.years }, (_,i) => ({
    year: i+1,
    "No Buffer":   Math.round(noBufferRows[i]?.endPort ?? 0),
    "With Buffer": Math.round(bufferRows[i]?.endPort ?? 0),
    "Cash Value":  Math.round(bufferRows[i]?.endCV ?? 0),
  })), [noBufferRows, bufferRows, params.years]);

  const incomeData = useMemo(() => Array.from({ length: params.years }, (_,i) => ({
    year: i+1,
    calYear: params.startYear + i,
    "No Buffer Income":   Math.round(noBufferRows[i]?.netIncome ?? 0),
    "Buffer Income":      Math.round(bufferRows[i]?.netIncome ?? 0),
  })), [noBufferRows, bufferRows, params.years, params.startYear]);

  const totalNetIncomeNB  = noBufferRows.reduce((s,r) => s + r.netIncome, 0);
  const totalNetIncomeBuf = bufferRows.reduce((s,r)  => s + r.netIncome, 0);
  const cvRemaining = bufferRows[params.years-1]?.endCV ?? 0;
  const yr10NB  = noBufferRows[9]?.endPort  ?? 0;
  const yr10Buf = bufferRows[9]?.endPort   ?? 0;
  const yr20NB  = noBufferRows[19]?.endPort ?? 0;
  const yr20Buf = bufferRows[19]?.endPort  ?? 0;

  const TABS = [
    { id:"overview", label:"Overview" },
    { id:"chart",    label:"Portfolio Chart" },
    { id:"income",   label:"Income Chart" },
    { id:"details",  label:"Year-by-Year" },
  ];

  const clientLabel = params.clientName.trim() ? `Prepared for ${params.clientName.trim()}` : null;

  return (
    <div style={{ minHeight:"100vh", background:"#f7f7f5", fontFamily:"'Georgia','Times New Roman',serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400&family=DM+Sans:wght@300;400;500;600;700&display=swap');
        *{box-sizing:border-box;margin:0;padding:0}
        input[type=range]{-webkit-appearance:none;appearance:none}
        input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:13px;height:13px;border-radius:50%;background:#0a0a0a;cursor:pointer;border:2px solid #fff;box-shadow:0 0 0 1px #0a0a0a;transition:transform 0.15s}
        input[type=range]::-webkit-slider-thumb:hover{transform:scale(1.35)}
        input[type=range]:focus{outline:none}
        ::-webkit-scrollbar{width:4px;height:4px}
        ::-webkit-scrollbar-track{background:#f0f0f0}
        ::-webkit-scrollbar-thumb{background:#ccc;border-radius:2px}
        .tbtn{transition:all 0.18s ease;cursor:pointer;border:none;background:none}
        .tbtn:hover{opacity:0.7}
        .rbtn{transition:all 0.18s ease;cursor:pointer}
        .rbtn:hover{background:#f0f0f0!important}
        @keyframes fadeUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        .fu{animation:fadeUp 0.3s ease forwards}
        @media print{aside{display:none!important}header .no-print{display:none!important}}
      `}</style>

      {/* ── Header ── */}
      <header style={{ background:"#0a0a0a", color:"#fff", padding:"0 1.75rem", display:"flex", alignItems:"center", justifyContent:"space-between", height:"54px", position:"sticky", top:0, zIndex:100, borderBottom:"1px solid #1a1a1a" }}>
        <div style={{ display:"flex", alignItems:"center", gap:"0.85rem" }}>
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
            <rect width="22" height="22" rx="11" fill="white" fillOpacity="0.1"/>
            <path d="M4 16L8 10L12 13L18 5" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <span style={{ fontFamily:"'Cormorant Garamond',serif", fontWeight:700, fontSize:"1.1rem", letterSpacing:"0.03em" }}>Volatility Buffer</span>
          <span style={{ width:"1px", height:"14px", background:"#333" }}/>
          <span style={{ fontFamily:"'DM Sans',sans-serif", fontWeight:300, fontSize:"0.68rem", color:"#666", letterSpacing:"0.1em", textTransform:"uppercase" }}>Income Illustration Tool</span>
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:"1rem" }} className="no-print">
          {clientLabel && <span style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.7rem", color:"#666", fontStyle:"italic" }}>{clientLabel}</span>}
          <button className="rbtn" onClick={reset}
            style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.65rem", fontWeight:600, letterSpacing:"0.08em", textTransform:"uppercase", color:"#888", background:"transparent", border:"1px solid #2a2a2a", borderRadius:"3px", padding:"0.3rem 0.75rem", cursor:"pointer" }}>
            ↺ Reset
          </button>
          <span style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.62rem", color:"#444", letterSpacing:"0.05em" }}>For Advisor Use Only</span>
        </div>
      </header>

      <div style={{ display:"grid", gridTemplateColumns:"290px 1fr", minHeight:"calc(100vh - 54px)" }}>

        {/* ── Sidebar ── */}
        <aside style={{ background:"#fff", borderRight:"1px solid #ebebeb", padding:"1.5rem 1.25rem", overflowY:"auto", position:"sticky", top:"54px", height:"calc(100vh - 54px)" }}>

          {/* Client name */}
          <div style={{ marginBottom:"1.5rem" }}>
            <div style={{ fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", color:"#bbb", marginBottom:"0.4rem", fontFamily:"'DM Sans',sans-serif" }}>Client Name</div>
            <input type="text" value={params.clientName} placeholder="e.g. John & Sarah Smith"
              onChange={e => set("clientName")(e.target.value)}
              style={{ width:"100%", fontFamily:"'DM Sans',sans-serif", fontSize:"0.85rem", color:"#0a0a0a", border:"none", borderBottom:"1.5px solid #e0e0e0", padding:"0.3rem 0", background:"transparent", outline:"none", letterSpacing:"0.01em" }} />
          </div>

          <div style={{ height:"1px", background:"#f0f0f0", margin:"0 0 1.25rem" }}/>

          <div style={{ fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", color:"#bbb", marginBottom:"1rem", fontFamily:"'DM Sans',sans-serif" }}>Capital Allocation</div>

          <InputField label="Investment Portfolio" value={params.portfolioValue} onChange={set("portfolioValue")}
            min={50000} max={20000000} step={50000} format="currency" note="S&P 500 / market account" />
          <InputField label="Cash Value (Life Insurance)" value={params.cashValue} onChange={set("cashValue")}
            min={0} max={10000000} step={25000} format="currency" note="Policy cash value — volatility buffer" />

          <div style={{ background:"#f8f8f6", borderRadius:"4px", padding:"0.55rem 0.75rem", marginBottom:"1.4rem", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <span style={{ fontSize:"0.66rem", color:"#999", fontFamily:"'DM Sans',sans-serif" }}>Total Capital (equal basis)</span>
            <span style={{ fontFamily:"'DM Mono',monospace", fontWeight:700, fontSize:"0.85rem", color:"#0a0a0a" }}>{fmt$(params.portfolioValue + params.cashValue)}</span>
          </div>

          <div style={{ height:"1px", background:"#f0f0f0", margin:"0 0 1.25rem" }}/>
          <div style={{ fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", color:"#bbb", marginBottom:"1rem", fontFamily:"'DM Sans',sans-serif" }}>Income & Growth</div>

          <InputField label="Net Annual Income Target" value={params.netIncome} onChange={set("netIncome")}
            min={5000} max={2000000} step={5000} format="currency" note="After-tax amount client receives" />
          <InputField label="Cash Value Growth Rate" value={params.cvGrowthRate} onChange={set("cvGrowthRate")}
            min={0.01} max={0.12} step={0.001} format="percent" note="IUL / whole life crediting rate" />
          <InputField label="Inflation Rate" value={params.inflationRate} onChange={set("inflationRate")}
            min={0} max={0.10} step={0.001} format="percent" note="Annual income need increase" />
          <InputField label="Tax Rate (portfolio)" value={params.taxRate} onChange={set("taxRate")}
            min={0} max={0.50} step={0.01} format="percent" note="Marginal rate on market distributions" />

          <div style={{ height:"1px", background:"#f0f0f0", margin:"0 0 1.25rem" }}/>
          <div style={{ fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", color:"#bbb", marginBottom:"1rem", fontFamily:"'DM Sans',sans-serif" }}>Historical Period</div>

          <InputField label="S&P 500 Start Year" value={params.startYear} onChange={set("startYear")}
            min={1928} max={2023} step={1} format="year" note="Model uses actual returns from this year" />
          <InputField label="Projection Length (Years)" value={params.years} onChange={set("years")}
            min={5} max={40} step={1} format="year" note="Number of years to illustrate" />

          <div style={{ background:"#0a0a0a", borderRadius:"4px", padding:"0.65rem 0.8rem", marginTop:"0.5rem" }}>
            <div style={{ fontSize:"0.58rem", color:"#555", letterSpacing:"0.08em", textTransform:"uppercase", fontFamily:"'DM Sans',sans-serif", marginBottom:"0.2rem" }}>S&P Data Used</div>
            <div style={{ fontFamily:"'DM Mono',monospace", color:"#fff", fontSize:"0.8rem", fontWeight:600 }}>{params.startYear} – {params.startYear + params.years - 1}</div>
          </div>
        </aside>

        {/* ── Main ── */}
        <main style={{ padding:"1.75rem 2rem", overflowY:"auto" }}>

          {/* Client banner */}
          {clientLabel && (
            <div style={{ background:"#f0f0ee", border:"1px solid #e0e0dc", borderRadius:"4px", padding:"0.55rem 1rem", marginBottom:"1.25rem", display:"flex", alignItems:"center", justifyContent:"space-between" }}>
              <span style={{ fontFamily:"'Cormorant Garamond',serif", fontStyle:"italic", fontSize:"0.95rem", color:"#444" }}>{clientLabel}</span>
              <span style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.62rem", color:"#aaa", letterSpacing:"0.06em" }}>{new Date().toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"})}</span>
            </div>
          )}

          {/* Tabs */}
          <div style={{ display:"flex", gap:0, marginBottom:"1.75rem", borderBottom:"2px solid #ebebeb" }}>
            {TABS.map(t => (
              <button key={t.id} className="tbtn" onClick={() => setActiveTab(t.id)}
                style={{ padding:"0.55rem 1.1rem", fontFamily:"'DM Sans',sans-serif", fontWeight:600, fontSize:"0.73rem", letterSpacing:"0.07em", textTransform:"uppercase", color:activeTab===t.id?"#0a0a0a":"#c0c0c0", borderBottom:activeTab===t.id?"2px solid #0a0a0a":"2px solid transparent", marginBottom:"-2px" }}>
                {t.label}
              </button>
            ))}
          </div>

          {/* ══ OVERVIEW ══ */}
          {activeTab==="overview" && (
            <div className="fu">
              {/* Hero */}
              <div style={{ background:"#0a0a0a", color:"#fff", borderRadius:"6px", padding:"1.75rem 2.25rem", marginBottom:"1.75rem", display:"grid", gridTemplateColumns:"1fr auto", alignItems:"center", gap:"2rem" }}>
                <div>
                  <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", color:"#555", marginBottom:"0.5rem" }}>Key Finding</div>
                  <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:"1.75rem", fontWeight:700, lineHeight:1.25, marginBottom:"0.6rem" }}>
                    {extraYears > 0
                      ? <>The volatility buffer extends the portfolio by <span style={{ color:"#d4a843" }}>{extraYears} {extraYears===1?"year":"years"}</span>.</>
                      : <>Both strategies lasted the full {params.years}-year projection.</>}
                  </div>
                  <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.78rem", color:"#666", lineHeight:1.65 }}>
                    By sourcing income from the cash value in the year after S&P down years, the portfolio avoids forced selling at a loss — allowing it to recover and compound longer.
                  </div>
                </div>
                <div style={{ textAlign:"center", minWidth:"100px" }}>
                  <div style={{ fontFamily:"'Cormorant Garamond',serif", fontSize:"3.2rem", fontWeight:700, lineHeight:1, color:extraYears>0?"#d4a843":"#fff" }}>
                    {extraYears > 0 ? `+${extraYears}` : "="}
                  </div>
                  <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.6rem", color:"#444", letterSpacing:"0.1em", textTransform:"uppercase", marginTop:"0.3rem" }}>Extra Years</div>
                </div>
              </div>

              {/* Stats table */}
              <div style={{ background:"#fff", border:"1px solid #ebebeb", borderRadius:"6px", padding:"1.25rem 1.5rem", marginBottom:"1.5rem" }}>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", marginBottom:"0.25rem" }}>
                  <div/>
                  <div style={{ textAlign:"center", fontFamily:"'DM Sans',sans-serif", fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.09em", textTransform:"uppercase", color:"#cc3333", padding:"0.3rem" }}>No Buffer</div>
                  <div style={{ textAlign:"center", fontFamily:"'DM Sans',sans-serif", fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.09em", textTransform:"uppercase", color:"#1a6b3c", padding:"0.3rem" }}>With Buffer</div>
                </div>
                <StatCard label="Years Portfolio Lasts" noVal={fmtYrs(nbYears)} bufVal={fmtYrs(bufYears)} highlight />
                <StatCard label="Balance at Year 10" noVal={fmt$(yr10NB)} bufVal={fmt$(yr10Buf)} />
                <StatCard label="Balance at Year 20" noVal={fmt$(yr20NB)} bufVal={fmt$(yr20Buf)} />
                <StatCard label="Total Net Income Distributed" noVal={fmt$(totalNetIncomeNB)} bufVal={fmt$(totalNetIncomeBuf)} />
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", paddingTop:"0.9rem", alignItems:"center" }}>
                  <div style={{ fontSize:"0.73rem", color:"#666", fontWeight:500, fontFamily:"'DM Sans',sans-serif" }}>Cash Value Remaining</div>
                  <div style={{ textAlign:"center", fontFamily:"'DM Mono',monospace", fontSize:"0.85rem", fontWeight:600, color:"#bbb", background:"#fafafa", padding:"0.35rem 0.4rem", borderRadius:"3px", margin:"0 0.2rem" }}>N/A</div>
                  <div style={{ textAlign:"center", fontFamily:"'DM Mono',monospace", fontSize:"0.85rem", fontWeight:600, color:"#2E74B5", background:"#f0f6ff", padding:"0.35rem 0.4rem", borderRadius:"3px", margin:"0 0.2rem" }}>{fmt$(cvRemaining)}</div>
                </div>
              </div>

              {/* Cards */}
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0.9rem" }}>
                {[
                  {icon:"⚖️", title:"Equal Capital Basis", body:"Both scenarios start with identical total dollars. No Buffer invests everything in the S&P 500. With Buffer splits it — portfolio + tax-free cash value."},
                  {icon:"🛡️", title:"The Buffer Rule", body:"When S&P closes down in year N, income in year N+1 comes from the cash value — not the portfolio. This lets the portfolio recover from the loss undisturbed."},
                  {icon:"💰", title:"Tax Efficiency", body:"Portfolio withdrawals are grossed up for your tax rate. Cash value loans are tax-free — so less gross must come out to deliver the same net income to the client."},
                  {icon:"📈", title:"Compounding Preserved", body:"Avoiding forced sales in down markets keeps more principal working. That preserved principal compounds during recovery years — the mathematical core of the strategy."},
                ].map((c,i) => (
                  <div key={i} style={{ background:"#fff", border:"1px solid #ebebeb", borderRadius:"6px", padding:"1.1rem" }}>
                    <div style={{ fontSize:"1.2rem", marginBottom:"0.4rem" }}>{c.icon}</div>
                    <div style={{ fontFamily:"'Cormorant Garamond',serif", fontWeight:700, fontSize:"0.92rem", color:"#0a0a0a", marginBottom:"0.35rem" }}>{c.title}</div>
                    <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.72rem", color:"#888", lineHeight:1.65 }}>{c.body}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ══ PORTFOLIO CHART ══ */}
          {activeTab==="chart" && (
            <div className="fu">
              <div style={{ background:"#fff", border:"1px solid #ebebeb", borderRadius:"6px", padding:"1.75rem", marginBottom:"1.25rem" }}>
                <div style={{ marginBottom:"1.25rem" }}>
                  <div style={{ fontFamily:"'Cormorant Garamond',serif", fontWeight:700, fontSize:"1.35rem", color:"#0a0a0a", marginBottom:"0.2rem" }}>Portfolio Balance Over Time</div>
                  <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.72rem", color:"#aaa" }}>
                    Actual S&P 500 returns {params.startYear}–{params.startYear+params.years-1} · Returns beyond 2023 use 6% assumption
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={400}>
                  <LineChart data={chartData} margin={{ top:8, right:16, left:16, bottom:16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                    <XAxis dataKey="year" tick={{ fontFamily:"'DM Mono',monospace", fontSize:9, fill:"#bbb" }} label={{ value:"Year", position:"insideBottom", offset:-8, fontFamily:"'DM Sans',sans-serif", fontSize:9, fill:"#ccc" }}/>
                    <YAxis tickFormatter={v => v>=1000000?`$${(v/1e6).toFixed(1)}M`:v>=1000?`$${(v/1000).toFixed(0)}K`:`$${v}`} tick={{ fontFamily:"'DM Mono',monospace", fontSize:9, fill:"#bbb" }}/>
                    <Tooltip content={<CustomTooltip/>}/>
                    <Legend wrapperStyle={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.72rem", paddingTop:"0.75rem" }}/>
                    <ReferenceLine y={0} stroke="#e8e8e8"/>
                    <Line type="monotone" dataKey="No Buffer" stroke="#cc3333" strokeWidth={2.5} dot={false} activeDot={{ r:5 }}/>
                    <Line type="monotone" dataKey="With Buffer" stroke="#1a6b3c" strokeWidth={2.5} dot={false} activeDot={{ r:5 }}/>
                    <Line type="monotone" dataKey="Cash Value" stroke="#2E74B5" strokeWidth={1.5} strokeDasharray="5 4" dot={false} activeDot={{ r:4 }}/>
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div style={{ background:"#fff", border:"1px solid #ebebeb", borderRadius:"6px", padding:"1rem 1.25rem" }}>
                <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.1em", textTransform:"uppercase", color:"#bbb", marginBottom:"0.65rem" }}>S&P 500 Down Years in Period</div>
                <div style={{ display:"flex", flexWrap:"wrap", gap:"0.35rem" }}>
                  {bufferRows.filter(r=>r.isDown).map((r,i) => (
                    <span key={i} style={{ background:"#fff5f5", border:"1px solid #f0cece", borderRadius:"3px", padding:"0.15rem 0.55rem", fontFamily:"'DM Mono',monospace", fontSize:"0.68rem", color:"#cc3333", fontWeight:700 }}>
                      {r.calYear} ({fmtPct(r.ret)})
                    </span>
                  ))}
                  {bufferRows.filter(r=>r.isDown).length===0 && <span style={{ fontSize:"0.72rem", color:"#ccc", fontFamily:"'DM Sans',sans-serif" }}>No down years in this period</span>}
                </div>
              </div>
            </div>
          )}

          {/* ══ INCOME CHART ══ */}
          {activeTab==="income" && (
            <div className="fu">
              <div style={{ background:"#fff", border:"1px solid #ebebeb", borderRadius:"6px", padding:"1.75rem", marginBottom:"1.25rem" }}>
                <div style={{ marginBottom:"1.25rem" }}>
                  <div style={{ fontFamily:"'Cormorant Garamond',serif", fontWeight:700, fontSize:"1.35rem", color:"#0a0a0a", marginBottom:"0.2rem" }}>Net Income Received Each Year</div>
                  <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.72rem", color:"#aaa" }}>
                    Inflation-adjusted net income distributed annually · Income stops when portfolio depletes
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={380}>
                  <BarChart data={incomeData} margin={{ top:8, right:16, left:16, bottom:16 }} barGap={2}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false}/>
                    <XAxis dataKey="year" tick={{ fontFamily:"'DM Mono',monospace", fontSize:9, fill:"#bbb" }} label={{ value:"Year", position:"insideBottom", offset:-8, fontFamily:"'DM Sans',sans-serif", fontSize:9, fill:"#ccc" }}/>
                    <YAxis tickFormatter={v => v>=1000?`$${(v/1000).toFixed(0)}K`:`$${v}`} tick={{ fontFamily:"'DM Mono',monospace", fontSize:9, fill:"#bbb" }}/>
                    <Tooltip content={<CustomTooltip/>}/>
                    <Legend wrapperStyle={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.72rem", paddingTop:"0.75rem" }}/>
                    <Bar dataKey="No Buffer Income" fill="#cc3333" fillOpacity={0.8} radius={[2,2,0,0]}/>
                    <Bar dataKey="Buffer Income" fill="#1a6b3c" fillOpacity={0.85} radius={[2,2,0,0]}/>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0.9rem" }}>
                <div style={{ background:"#fff5f5", border:"1px solid #f0d8d8", borderRadius:"6px", padding:"1rem 1.25rem" }}>
                  <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.1em", textTransform:"uppercase", color:"#cc3333", marginBottom:"0.4rem" }}>No Buffer — Total Income</div>
                  <div style={{ fontFamily:"'DM Mono',monospace", fontSize:"1.4rem", fontWeight:800, color:"#cc3333" }}>{fmt$(totalNetIncomeNB)}</div>
                  <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.7rem", color:"#bbb", marginTop:"0.2rem" }}>over {nbYears ?? params.years} years</div>
                </div>
                <div style={{ background:"#f4faf6", border:"1px solid #d0e8d8", borderRadius:"6px", padding:"1rem 1.25rem" }}>
                  <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.62rem", fontWeight:700, letterSpacing:"0.1em", textTransform:"uppercase", color:"#1a6b3c", marginBottom:"0.4rem" }}>With Buffer — Total Income</div>
                  <div style={{ fontFamily:"'DM Mono',monospace", fontSize:"1.4rem", fontWeight:800, color:"#1a6b3c" }}>{fmt$(totalNetIncomeBuf)}</div>
                  <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.7rem", color:"#bbb", marginTop:"0.2rem" }}>over {bufYears ?? params.years} years</div>
                </div>
              </div>
            </div>
          )}

          {/* ══ YEAR-BY-YEAR ══ */}
          {activeTab==="details" && (
            <div className="fu">
              <div style={{ display:"flex", gap:"0.45rem", marginBottom:"1.1rem" }}>
                {[["buffer","With Volatility Buffer"],["no_buffer","No Buffer"]].map(([id,lbl]) => (
                  <button key={id} className="tbtn" onClick={() => setTableTab(id)}
                    style={{ padding:"0.4rem 0.9rem", borderRadius:"3px", border:"1px solid", fontFamily:"'DM Sans',sans-serif", fontSize:"0.68rem", fontWeight:600, letterSpacing:"0.06em", background:tableTab===id?"#0a0a0a":"#fff", color:tableTab===id?"#fff":"#aaa", borderColor:tableTab===id?"#0a0a0a":"#e0e0e0" }}>
                    {lbl}
                  </button>
                ))}
              </div>
              <div style={{ background:"#fff", border:"1px solid #ebebeb", borderRadius:"6px", overflow:"hidden" }}>
                <div style={{ padding:"0.9rem 1.25rem", borderBottom:"1px solid #f0f0f0", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                  <div style={{ fontFamily:"'Cormorant Garamond',serif", fontWeight:700, fontSize:"1rem" }}>
                    {tableTab==="buffer" ? "With Volatility Buffer — Detail" : "No Buffer — Detail"}
                  </div>
                  {tableTab==="buffer" && (
                    <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:"0.62rem", color:"#bbb", letterSpacing:"0.06em" }}>
                      {bufferRows.filter(r=>r.src==="Cash Value").length} years sourced from cash value
                    </div>
                  )}
                </div>
                <TableSection rows={tableTab==="buffer" ? bufferRows : noBufferRows} mode={tableTab}/>
              </div>
              <div style={{ marginTop:"0.65rem", display:"flex", gap:"1.25rem", fontFamily:"'DM Sans',sans-serif", fontSize:"0.65rem", color:"#ccc" }}>
                <span>🟡 S&P down year</span>
                <span style={{ color:"#cc3333" }}>■ Portfolio depleted</span>
                <span style={{ color:"#1a6b3c" }}>■ CV withdrawal year</span>
              </div>
            </div>
          )}

          {/* Footer */}
          <div style={{ marginTop:"2.5rem", paddingTop:"1.25rem", borderTop:"1px solid #ebebeb", fontFamily:"'DM Sans',sans-serif", fontSize:"0.62rem", color:"#ccc", lineHeight:1.75 }}>
            <strong style={{ color:"#bbb" }}>Disclosure:</strong> This illustration uses actual historical S&P 500 total return data for the selected period. Past performance does not guarantee future results. This tool is for educational and illustrative purposes only and does not constitute financial advice. Tax treatment assumptions are simplified; actual results will vary. Consult a qualified financial and tax advisor before making any financial decisions.
          </div>
        </main>
      </div>
    </div>
  );
}
