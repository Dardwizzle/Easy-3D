import React,{useEffect,useState} from 'react';
import type {ScenePart} from '../types/model';
import {getPartWorldDimensions} from '../engine/geometryKernel';

export function FeatureEditor({part,onApply}:{part:ScenePart;onApply:(index:number,dims:[number,number,number])=>void}) {
 const [index,setIndex]=useState(0);
 const [values,setValues]=useState(['','','']);
 const operands=part.featureHistory?.operands ?? [];
 const selected=Math.min(index,Math.max(0,operands.length-1));
 useEffect(()=>{
   if(operands[selected])setValues(getPartWorldDimensions(operands[selected]).map(v=>String(Number(v.toFixed(4)))));
 },[part,selected]);
 if(!operands.length)return null;
 return <section className="space-y-2 border-t pt-3" style={{borderColor:'var(--e3d-border)'}}>
   <h3 className="text-xs font-semibold">Editable features</h3>
   <p className="text-[11px]" style={{color:'var(--e3d-text-muted)'}}>Edit a source shape and rebuild the {part.featureHistory?.operation}. Dimensions are in millimeters.</p>
   <select aria-label="Source feature" value={selected} onChange={e=>setIndex(Number(e.target.value))} className="w-full rounded border p-1 text-xs" style={{background:'var(--e3d-surface-2)',borderColor:'var(--e3d-border)'}}>
    {operands.map((p,i)=><option key={i} value={i}>{i===0?'Base':'Tool '+i} · {p.name}</option>)}
   </select>
   <div className="grid grid-cols-3 gap-1">
    {['Width','Height','Depth'].map((label,i)=><label key={label} className="text-[11px]">{label}
     <input type="number" min="0" step="any" value={values[i]} className="w-full rounded border p-1 text-xs" style={{background:'var(--e3d-surface-2)',borderColor:'var(--e3d-border)'}} onChange={e=>{const next=[...values];next[i]=e.target.value;if(operands[selected]?.sourceKind==='cylinder' && (i===0||i===2))next[i===0?2:0]=e.target.value;setValues(next)}}/>
    </label>)}
   </div>
   <button type="button" disabled={values.some(v=>!Number.isFinite(Number(v))||Number(v)<=0)} onClick={()=>onApply(selected,values.map(Number) as [number,number,number])} className="rounded px-3 py-1 text-xs font-semibold disabled:opacity-40" style={{background:'var(--e3d-accent)',color:'var(--e3d-accent-fg)'}}>Rebuild feature</button>
 </section>;
}
