import type { TDocumentDefinitions, Content, TableCell } from 'pdfmake/interfaces';
import type { R } from './ui';

const money = (value: unknown) => '₹' + Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const timestamp = (value: unknown) => value ? new Intl.DateTimeFormat('en-IN', { timeZone:'Asia/Kolkata', day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' }).format(new Date(String(value))) : '—';
const txt = (v: unknown) => String(v ?? '');

// PDF is assembled locally from the already loaded, server-priced invoice snapshot.
// No patient or invoice information is sent to a third-party PDF service.
export async function downloadBillPdf(row: R, clinic: R) {
  const pdfMake = await import('pdfmake/build/pdfmake');
  const fontResponse = await fetch('/fonts/NotoSansDevanagari.ttf');
  if (!fontResponse.ok) throw new Error('The PDF font could not be loaded. Please try again.');
  const blob = await fontResponse.blob();
  const font64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader(); reader.onerror = () => reject(new Error('PDF font could not be read.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(blob);
  });
  const vfs = { 'NotoSansDevanagari.ttf': font64 };
  const fonts = { Clinic: { normal:'NotoSansDevanagari.ttf', bold:'NotoSansDevanagari.ttf', italics:'NotoSansDevanagari.ttf', bolditalics:'NotoSansDevanagari.ttf' } };
  const items: R[] = Array.isArray(row.items_json) ? row.items_json : [];
  const subtotal = items.reduce((n, item) => n + Math.round(Number(item.rate_inr) * 100) * Number(item.qty), 0) / 100;
  const status = row.status === 'Void' ? 'VOID — Not payable' : row.status === 'Paid' ? 'PAID' : 'PAYMENT DUE';
  const itemRows: TableCell[][] = items.map((item, index) => [
    {text: String(index+1),color:'#596978'}, {text:txt(item.name)},
    {text:txt(item.qty),alignment:'right'}, {text:money(item.rate_inr),alignment:'right'},
    {text:money(Number(item.qty)*Number(item.rate_inr)),alignment:'right'}
  ]);
  const summaries: TableCell[][] = [
    [{text:'Services subtotal',colSpan:3,alignment:'right'}, {}, {}, {text:money(subtotal),alignment:'right'}],
    ...(Number(row.misc_amount) ? [[{text:'Consumables: '+txt(row.misc_note),colSpan:3,alignment:'right'}, {}, {}, {text:money(row.misc_amount),alignment:'right'}] as TableCell[]] : []),
    ...(Number(row.discount_inr) ? [[{text:'Discount',colSpan:3,alignment:'right'}, {}, {}, {text:'−'+money(row.discount_inr),alignment:'right'}] as TableCell[]] : []),
    [{text:'TOTAL',colSpan:3,alignment:'right',bold:true,fillColor:'#edf5f2'}, {}, {}, {text:money(row.total_inr),alignment:'right',bold:true,fillColor:'#edf5f2'}]
  ];
  const content: Content[] = [
    {columns:[{width:'*',stack:[{text:txt(clinic.name)||'Clinic',fontSize:19,bold:true,color:'#173d36'}, {text:txt(clinic.address),color:'#536675',margin:[0,5,0,0]}, {text:'Phone: '+txt(clinic.phone)+'   |   Registration: '+txt(clinic.reg_no),color:'#536675',margin:[0,3,0,0]}]}, {width:'auto',stack:[{text:'ITEMISED BILL',fontSize:15,bold:true,alignment:'right'}, {text:status,alignment:'right',color:row.status==='Void'?'#a22d34':'#176550',margin:[0,7,0,0]}]}],columnGap:15},
    {canvas:[{type:'line',x1:0,y1:0,x2:515,y2:0,lineWidth:1,lineColor:'#d7e2df'}],margin:[0,15,0,14]},
    {columns:[{stack:[{text:'PATIENT',fontSize:9,color:'#647985'},{text:txt(row.name),fontSize:12,bold:true,margin:[0,4,0,2]},{text:'Patient ID: '+txt(row.patient_code)},{text:'Phone: '+txt(row.phone)}]},{stack:[{text:'INVOICE DETAILS',fontSize:9,color:'#647985'},{text:'Invoice: '+txt(row.invoice_no),margin:[0,4,0,2]},{text:'Issued: '+timestamp(row.created_at)}]}],columnGap:24,margin:[0,0,0,18]},
    {table:{headerRows:1,widths:[22,'*',35,70,78],body:[[{text:'#',bold:true},{text:'Service / item',bold:true},{text:'Qty',bold:true,alignment:'right'},{text:'Rate',bold:true,alignment:'right'},{text:'Amount',bold:true,alignment:'right'}],...itemRows]},layout:{fillColor:(i:number)=>i===0?'#e9f2ef':null,hLineColor:()=> '#dbe5e2',vLineWidth:()=>0,paddingTop:()=>8,paddingBottom:()=>8}},
    {table:{widths:['*',40,70,78],body:summaries},layout:{hLineColor:()=> '#dbe5e2',vLineWidth:()=>0,paddingTop:()=>6,paddingBottom:()=>6},margin:[0,10,0,14]},
    {text:row.status==='Void'?'Void reason: '+txt(row.void_reason):row.status==='Paid'?'Payment: '+txt(row.payment_mode)+' · Received '+timestamp(row.paid_at):'Payment status: Outstanding',bold:true,margin:[0,0,0,8]},
    {text:'DEMONSTRATION ONLY — Not a valid financial document',fontSize:9,color:'#7c5550',margin:[0,18,0,0]}
  ];
  const doc: TDocumentDefinitions = {pageSize:'A4',pageMargins:[40,40,40,48],defaultStyle:{font:'Clinic',fontSize:10,color:'#1c313d'},content,footer:(currentPage,pageCount)=>({text:`Demo document · ${currentPage} / ${pageCount}`,alignment:'right',fontSize:8,color:'#6d7c83',margin:[40,10,40,0]})};
  pdfMake.createPdf(doc, undefined, fonts, vfs).download(`invoice-${txt(row.invoice_no).replace(/[^a-z0-9_-]+/gi,'-') || row.id}.pdf`);
}
