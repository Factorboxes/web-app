import {money,fruitThresholds,tierThresholds} from '@/lib/catalog';
import styles from './rate-progress.module.css';

export default function RateProgress({baseSubtotal,fruit,standard}:{baseSubtotal:number,fruit:boolean,standard:boolean}){
 return <>{standard&&<Progress baseSubtotal={baseSubtotal} limits={tierThresholds} label="กล่องทั่วไป"/>}{fruit&&<Progress baseSubtotal={baseSubtotal} limits={fruitThresholds} label="กล่องผลไม้"/>}</>;
}
function Progress({baseSubtotal,limits,label}:{baseSubtotal:number,limits:number[],label:string}){
 const next=limits.findIndex(limit=>baseSubtotal<limit*100);
 const target=next<0?null:limits[next];
 const current=next===0?null:limits[next<0?limits.length-1:next-1];
 const fmt=(n:number)=>n.toLocaleString('th-TH');
 return <div className={styles.box} aria-live="polite" aria-atomic="true">
   <small>{label} · {current===null?'ยอดขั้นต่ำสำหรับส่งฟรี':'ส่งฟรีแล้ว · เรทปัจจุบัน '+fmt(current)+' บาท'}</small>
   {target===null?<strong>ได้รับเรทสูงสุดแล้ว</strong>:<>
     <strong>เพิ่มอีก {money(target*100-baseSubtotal)} บาท {next===0?'ก็ส่งฟรี':'ถึงเรท '+fmt(target)+' บาท'}</strong>
     <progress aria-label={'ยอดสะสมสำหรับเรท '+fmt(target)+' บาท'} max={target*100} value={baseSubtotal}/>
   </>}
   <small>ยอดสะสม ฿{money(baseSubtotal)} · คิดจากราคาเรทแรก รวม VAT ก่อนใช้คูปอง</small>
 </div>;
}
