import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock3, Database, FileText, HardDrive, RefreshCw, Server, ShieldAlert, Wifi } from 'lucide-react';
import { apiClient } from '../services/apiClient';

interface ClientOption { id:string; code:string; name:string; grant_expires_at?:string|null; is_active?:boolean; }
interface Props { clients:ClientOption[]; apiHealth:{status?:string;environment?:string;database?:{status?:string;engine?:string;latencyMs?:number;error?:string}}|null; healthLoading:boolean; onRefresh:()=>void; }
interface HealthSnapshot {
  success:boolean; generatedAt:string;
  services:{api:{status:string;runtime:{nodeVersion:string;uptimeSeconds:number;memory:{rssBytes:number;heapUsedBytes:number;heapTotalBytes:number};environment:string}};
    database:{status:string;database_name?:string;database_size?:string;active_queries?:number;max_connections?:number;error?:string};
    applicationErrors:{status:string;data?:{total:number;unresolved:number;last24h:number;openErrors:number};error?:string};
    sync:{status:string;data?:{operations24h:number;failures24h:number;lastOperationAt?:string};error?:string};
    hosting:{status:string;provider:string;controlPanelLogs:string;note:string}};
}
interface AppError {id:string;source:string;severity:string;error_code?:string|null;message:string;stack?:string|null;route?:string|null;method?:string|null;status_code?:number|null;created_at:string;resolved_at?:string|null;}
interface SyncLog {operation_id:string;entity_type?:string;record_id?:string;action?:string;processed_at?:string;status?:string;}
const date=(v?:string|null)=>v?new Date(v).toLocaleString():'—';
const bytes=(v:number)=>v<1024*1024?(v/1024).toFixed(0)+' KB':(v/1024/1024).toFixed(1)+' MB';
const ago=(v:number)=>{const d=Math.max(0,v);return d<60?d+' sec':d<3600?Math.floor(d/60)+' min':Math.floor(d/3600)+' hr';};

export const DeveloperSystemHealthWorkspace:React.FC<Props>=({clients,apiHealth,healthLoading,onRefresh})=>{
  const [selected,setSelected]=useState('');
  const [snapshot,setSnapshot]=useState<HealthSnapshot|null>(null);
  const [errors,setErrors]=useState<AppError[]>([]);
  const [syncLogs,setSyncLogs]=useState<SyncLog[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [filter,setFilter]=useState<'ALL'|'OPEN'|'FATAL'>('ALL');
  const [search,setSearch]=useState('');
  const [sourceFilter,setSourceFilter]=useState('ALL');
  const [timeRange,setTimeRange]=useState<'24h'|'7d'|'30d'|'ALL'>('7d');
  const [page,setPage]=useState(1);
  const [resolvingId,setResolvingId]=useState('');
  const [resolutionNote,setResolutionNote]=useState('');
  const [actionError,setActionError]=useState('');
  const pageSize=15;
  const available=useMemo(()=>clients.filter(c=>c.is_active!==false&&(!c.grant_expires_at||new Date(c.grant_expires_at).getTime()>Date.now())),[clients]);
  useEffect(()=>{if(!selected&&available.length)setSelected(available[0].id);else if(selected&&!clients.some(c=>c.id===selected))setSelected(available[0]?.id||'');},[selected,available,clients]);
  const load=useCallback(async()=>{
    if(!selected){setSnapshot(null);setErrors([]);setSyncLogs([]);return;}
    setLoading(true);setError('');
    const root='/api/developer-crm/me/clients/'+encodeURIComponent(selected);
    try{
      const [health,appErrors,logs]=await Promise.all([
        apiClient.get<HealthSnapshot>(root+'/platform-health',45000),
        apiClient.get<{success:boolean;errors:AppError[];summary:any}>(root+'/application-errors?limit=100',45000),
        apiClient.get<{success:boolean;logs:SyncLog[]}>(root+'/logs?limit=100',45000)
      ]);
      if(health.status!==200||!health.data?.success)throw new Error(health.error||'Selected client diagnostics could not be loaded. Check app.logs.view permission.');
      setSnapshot(health.data);
      setErrors(appErrors.status===200&&appErrors.data?.success?appErrors.data.errors||[]:[]);
      setSyncLogs(logs.status===200&&logs.data?.success?logs.data.logs||[]:[]);
      if(appErrors.status!==200||logs.status!==200)setError('Health summary loaded. Some log feeds are unavailable or the grant does not include the required log permission.');
    }catch(e:any){setSnapshot(null);setErrors([]);setSyncLogs([]);setError(e?.message||'System diagnostics unavailable.');}
    finally{setLoading(false);}
  },[selected]);
  useEffect(()=>{void load();},[load]);
  const visibleErrors=useMemo(()=>errors.filter(e=>{
    const q=search.trim().toLowerCase();
    const match=!q||[e.message,e.route,e.error_code,e.source,e.method,e.status_code].some(v=>String(v??'').toLowerCase().includes(q));
    const severityMatch=filter==='ALL'||(filter==='OPEN'&&!e.resolved_at)||(filter==='FATAL'&&['fatal','error'].includes(String(e.severity).toLowerCase()));
    const sourceMatch=sourceFilter==='ALL'||e.source===sourceFilter;
    const age=Date.now()-new Date(e.created_at).getTime();
    const timeMatch=timeRange==='ALL'||(Number.isFinite(age)&&age<=(timeRange==='24h'?86400000:timeRange==='7d'?604800000:2592000000));
    return match&&severityMatch&&sourceMatch&&timeMatch;
  }),[errors,search,filter,sourceFilter,timeRange]);
  const pageCount=Math.max(1,Math.ceil(visibleErrors.length/pageSize));
  const pagedErrors=visibleErrors.slice((page-1)*pageSize,page*pageSize);
  useEffect(()=>setPage(1),[search,filter,sourceFilter,timeRange]);
  const exportErrors=()=>{
    const columns=['created_at','severity','source','error_code','route','method','status_code','message','resolved_at'];
    const csv=[columns.join(','),...visibleErrors.map(row=>columns.map(key=>{const value=(row as any)[key]??'';return '"'+String(value).replace(/"/g,'""').replace(/[\r\n]+/g,' ')+'"';}).join(','))].join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='teqverse-application-logs.csv';link.click();URL.revokeObjectURL(url);
  };
  const resolveError=async(errorId:string)=>{
    if(resolutionNote.trim().length<5){setActionError('Enter a resolution note with at least 5 characters.');return;}
    setActionError('');
    const result=await apiClient.patch<{success:boolean;error?:string}>('/api/developer-crm/me/clients/'+encodeURIComponent(selected)+'/application-errors/'+encodeURIComponent(errorId)+'/resolve',{resolutionNote:resolutionNote.trim()},45000);
    if(result.status!==200||!result.data?.success){setActionError(result.error||result.data?.error||'Could not resolve this error.');return;}
    setErrors(current=>current.map(item=>item.id===errorId?{...item,resolved_at:new Date().toISOString()}:item));
    setResolvingId('');setResolutionNote('');
  };
  const selectedClient=clients.find(c=>c.id===selected);
  const db=snapshot?.services.database,rt=snapshot?.services.api.runtime,app=snapshot?.services.applicationErrors.data,sync=snapshot?.services.sync.data;
  const statusColor=(status?:string)=>status==='healthy'?'text-emerald-300':status==='runtime_visible'?'text-sky-300':'text-amber-300';
  return <section id="system-health" className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-emerald-300">Platform observability</p><h1 className="mt-1 text-xl font-black text-white sm:text-2xl">System health & diagnostics</h1><p className="mt-1 text-xs text-slate-400">Frontend telemetry, backend runtime, Hostinger application process, Neon PostgreSQL and school sync logs.</p></div><button onClick={()=>{onRefresh();void load();}} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-[10px] font-bold text-slate-200 disabled:opacity-50"><RefreshCw className={'h-3.5 w-3.5 '+(loading?'animate-spin':'')}/>Refresh all checks</button></div>
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4"><div className="grid gap-3 sm:grid-cols-[minmax(220px,1fr)_auto] sm:items-end"><label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Select client institution<select value={selected} onChange={e=>setSelected(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-xs text-white"><option value="">Choose an active client…</option>{clients.map(c=><option key={c.id} value={c.id} disabled={c.is_active===false||(!!c.grant_expires_at&&new Date(c.grant_expires_at).getTime()<=Date.now())}>{c.name} · {c.code}{c.is_active===false?' · inactive':c.grant_expires_at&&new Date(c.grant_expires_at).getTime()<=Date.now()?' · expired':''}</option>)}</select></label><p className="text-[10px] text-slate-500">{selectedClient?selectedClient.code+' · '+selectedClient.name:'Choose a client to load tenant-scoped logs'}</p></div>{error&&<p role="alert" className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-[10px] text-amber-200">{error}</p>}</div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[{name:'API / backend',value:healthLoading?'Checking':apiHealth?.status||'Unknown',sub:apiHealth?.environment||'Production API',icon:Server,status:apiHealth?.status==='healthy'?'healthy':'unknown'},{name:'Neon PostgreSQL',value:db?.status==='healthy'?'Connected':healthLoading?'Checking':'Needs attention',sub:db?.database_name||apiHealth?.database?.engine||'Database status',icon:Database,status:db?.status},{name:'Application errors',value:app?.unresolved??'—',sub:(app?.last24h??'—')+' recorded in 24 hours',icon:ShieldAlert,status:app?.openErrors?'degraded':'healthy'},{name:'Sync failures · 24h',value:sync?.failures24h??'—',sub:(sync?.operations24h??'—')+' total operations',icon:Activity,status:sync?.failures24h?'degraded':'healthy'}].map(item=><article key={item.name} className="rounded-2xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center justify-between"><p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">{item.name}</p><item.icon className="h-4 w-4 text-sky-300"/></div><p className={'mt-3 text-xl font-black '+statusColor(item.status)}>{item.value}</p><p className="mt-1 text-[10px] text-slate-500">{item.sub}</p></article>)}
    </div>
    <div className="grid gap-3 xl:grid-cols-3">
      <article className="rounded-2xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center gap-2"><Server className="h-4 w-4 text-sky-300"/><h2 className="text-xs font-bold text-white">Backend runtime</h2></div><p className="mt-3 text-[10px] text-slate-400">Node.js {rt?.nodeVersion||'—'} · {rt?ago(rt.uptimeSeconds):'—'} uptime</p><p className="mt-1 text-[10px] text-slate-400">Heap {rt?bytes(rt.memory.heapUsedBytes):'—'} / {rt?bytes(rt.memory.heapTotalBytes):'—'} · RSS {rt?bytes(rt.memory.rssBytes):'—'}</p><p className="mt-2 text-[9px] text-slate-500">Environment: {rt?.environment||'—'}</p></article>
      <article className="rounded-2xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center gap-2"><HardDrive className="h-4 w-4 text-emerald-300"/><h2 className="text-xs font-bold text-white">Hostinger application runtime</h2></div><p className={'mt-3 text-xs font-bold '+statusColor(snapshot?.services.hosting.status)}>{snapshot?.services.hosting.status==='runtime_visible'?'Application process reachable':'Waiting for selected client checks'}</p><p className="mt-1 text-[10px] leading-5 text-slate-400">{snapshot?.services.hosting.note||'Runtime diagnostics load after selecting a client.'}</p><p className="mt-2 text-[9px] text-amber-200">Control-panel deployment/build logs: not connected</p></article>
      <article className="rounded-2xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center gap-2"><Database className="h-4 w-4 text-violet-300"/><h2 className="text-xs font-bold text-white">Neon database</h2></div><p className="mt-3 text-xs font-bold text-white">{db?.database_name||'—'} · {db?.database_size||'—'}</p><p className="mt-1 text-[10px] text-slate-400">Active queries: {db?.active_queries??'—'} / {db?.max_connections??'—'}</p><p className="mt-2 text-[9px] text-slate-500">Latency: {apiHealth?.database?.latencyMs!=null?apiHealth.database.latencyMs+' ms':'Not exposed by health endpoint'}</p></article>
    </div>
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-bold text-white">Frontend & backend error logs</h2><p className="mt-1 text-[10px] text-slate-500">Sanitized application telemetry for the selected institution</p></div><div className="flex items-center gap-2"><span className="text-[10px] text-slate-500">{visibleErrors.length} matching / {errors.length} loaded</span><button onClick={exportErrors} disabled={!visibleErrors.length} className="rounded-lg border border-slate-700 px-3 py-2 text-[9px] font-bold text-slate-200 disabled:opacity-40">Export CSV</button></div></div><div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_150px_130px_130px]"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search message, route, code or status…" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-[10px] text-white"/><select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-[10px] text-white"><option value="ALL">All severities</option><option value="OPEN">Unresolved only</option><option value="FATAL">Errors / fatal</option></select><select value={sourceFilter} onChange={e=>setSourceFilter(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-[10px] text-white"><option value="ALL">All sources</option><option value="frontend">Frontend</option><option value="api">API</option><option value="window_error">Window errors</option><option value="unhandled_rejection">Unhandled promise</option><option value="error_boundary">Error boundary</option></select><select value={timeRange} onChange={e=>setTimeRange(e.target.value as typeof timeRange)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-[10px] text-white"><option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="ALL">All available</option></select></div><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="text-[9px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-2">Time</th><th className="px-3 py-2">Severity</th><th className="px-3 py-2">Source</th><th className="px-3 py-2">Route</th><th className="px-3 py-2">Message</th><th className="px-3 py-2">Status</th></tr></thead><tbody className="divide-y divide-slate-800">{pagedErrors.map(e=><tr key={e.id}><td className="px-3 py-2 text-[9px] text-slate-400">{date(e.created_at)}</td><td className="px-3 py-2 text-[9px] font-bold text-rose-300">{e.severity}</td><td className="px-3 py-2 text-[9px] text-slate-300">{e.source}</td><td className="max-w-[180px] truncate px-3 py-2 text-[9px] text-sky-200">{e.method||''} {e.route||'—'} {e.status_code||''}</td><td className="max-w-[360px] px-3 py-2 text-[9px] text-slate-300"><p>{e.message}</p>{e.error_code&&<p className="mt-1 font-mono text-[8px] text-slate-500">{e.error_code}</p>}{e.stack&&<details className="mt-1"><summary className="cursor-pointer text-[8px] text-sky-300">View stack trace</summary><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-slate-950 p-2 text-[8px] text-slate-400">{e.stack}</pre></details>}</td><td className="px-3 py-2 text-[9px] text-slate-400">{e.resolved_at?'Resolved':<button onClick={()=>{setResolvingId(e.id);setActionError('');}} className="rounded-md border border-emerald-500/30 px-2 py-1 text-emerald-200">Resolve</button>}</td></tr>)}</tbody></table>{visibleErrors.length===0&&<p className="p-6 text-center text-[10px] text-slate-500">{loading?'Loading telemetry…':'No matching application errors were returned.'}</p>}</div><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="text-[9px] text-slate-500">Showing {visibleErrors.length?((page-1)*pageSize+1):0}–{Math.min(page*pageSize,visibleErrors.length)} of {visibleErrors.length}</span><div className="flex items-center gap-2"><button onClick={()=>setPage(p=>Math.max(1,p-1))} disabled={page<=1} className="rounded-lg border border-slate-700 px-3 py-2 text-[9px] text-slate-300 disabled:opacity-40">Previous</button><span className="text-[9px] text-slate-400">Page {page} / {pageCount}</span><button onClick={()=>setPage(p=>Math.min(pageCount,p+1))} disabled={page>=pageCount} className="rounded-lg border border-slate-700 px-3 py-2 text-[9px] text-slate-300 disabled:opacity-40">Next</button></div></div>{resolvingId&&<div className="mt-3 flex flex-wrap gap-2"><input value={resolutionNote} onChange={e=>setResolutionNote(e.target.value)} placeholder="Resolution note (minimum 5 characters)" className="min-w-[240px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-[10px] text-white"/><button onClick={()=>void resolveError(resolvingId)} className="rounded-lg bg-emerald-500/15 px-3 py-2 text-[10px] font-bold text-emerald-200">Save resolution</button><button onClick={()=>{setResolvingId('');setResolutionNote('');setActionError('');}} className="rounded-lg border border-slate-700 px-3 py-2 text-[10px] text-slate-300">Cancel</button></div>}{actionError&&<p role="alert" className="mt-2 text-[10px] text-rose-300">{actionError}</p>}</div>
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4"><div className="flex items-center justify-between"><div><h2 className="text-sm font-bold text-white">Recent sync / backend operation logs</h2><p className="mt-1 text-[10px] text-slate-500">Latest 100 operation records from the selected institution</p></div><FileText className="h-4 w-4 text-sky-300"/></div><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[680px] text-left"><thead className="text-[9px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-2">Processed</th><th className="px-3 py-2">Operation</th><th className="px-3 py-2">Entity</th><th className="px-3 py-2">Action</th><th className="px-3 py-2">Status</th></tr></thead><tbody className="divide-y divide-slate-800">{syncLogs.map((l,i)=><tr key={l.operation_id||i}><td className="px-3 py-2 text-[9px] text-slate-400">{date(l.processed_at)}</td><td className="px-3 py-2 font-mono text-[9px] text-slate-300">{l.operation_id||'—'}</td><td className="px-3 py-2 text-[9px] text-slate-300">{l.entity_type||'—'}</td><td className="px-3 py-2 text-[9px] text-slate-300">{l.action||'—'}</td><td className={'px-3 py-2 text-[9px] font-bold '+(String(l.status).toLowerCase()==='success'?'text-emerald-300':'text-amber-300')}>{l.status||'—'}</td></tr>)}</tbody></table>{syncLogs.length===0&&<p className="p-6 text-center text-[10px] text-slate-500">No sync log rows returned.</p>}</div></div>
    <p className="text-[9px] leading-5 text-slate-500">Security: logs are tenant-scoped and permission-checked. Hostinger control-panel raw logs and Neon provider-level query logs are not exposed by the application runtime; this page reports application-visible runtime and PostgreSQL metrics only. Last refreshed: {snapshot?date(snapshot.generatedAt):'—'}</p>
  </section>;
};
