// Single-file, added-line fixtures. The expected label is set by construction.
// Each tuple gives an add-on, a different add-on, a required amount and a fee.
const rows = [
 ['coupon','shipping',2,3],['rebate','postage',4,5],['credit','packing',5,2],
 ['voucher','freight',6,3],['refund','handling',3,5],['markdown','insurance',2,6],
 ['discount','service',8,4],['reward','delivery',5,3],['points','wrapping',7,4],['bonus','express',9,2]
]
export const groups = ['Identical edits','Equivalent logic','Contradictory rules','Shared file, separate functions','Unrelated files']
export const pairs = rows.flatMap(([a,b,n,m])=>{
 const left=a+'.js',right='cart.js',subtract='total -= '+n, fee='total += '+m
 const intent='Apply one $'+n+' '+a+'.'
 return [
  [0,left,right,subtract,subtract,intent,true],
  [1,left,right,subtract,'total = total - '+n,intent,true],
  [2,left,right,'minOrder = '+n,'minOrder = '+(n+1),'Use one minimum order value across both screens.',true],
  [3,right,right,'function '+a+'() { return '+n+' }','function '+b+'() { return '+m+' }','Add separate helpers for '+a+' and '+b+'.',false],
  [4,left,b+'.js',subtract,fee,'Apply both the '+a+' and the '+b+' charge.',false]
 ].map(([group,f,g,x,y,task,expected])=>({group,f,g,x,y,task,expected}))
})
// For these fixtures each diff consists of one useful added line and no rename.
// A browser illustration of the local policy, not an import of server internals.
export function assess(p,mode){
 const flag=mode==='path'?p.f===p.g:p.f===p.g||p.x===p.y
 return {...p,flag,correct:flag===p.expected}
}
export function run(mode){
 const tests=pairs.map(p=>assess(p,mode))
 const tp=tests.filter(p=>p.correct&&p.flag).length
 const fp=tests.filter(p=>!p.correct&&p.flag).length
 const fn=tests.filter(p=>!p.correct&&!p.flag).length
 const pct=(n,d)=>d?Math.round(n*100/d)+'%':'N/A'
 return {tests,tp,fp,fn,precision:pct(tp,tp+fp),recall:pct(tp,tp+fn)}
}
export const scenarios=[
 {name:'Double discount',icon:'ShoppingBag',title:'Two agents.',accent:'One coupon.',intro:'Relay coordinates coding agents on GitHub. Here, two agents applied the same $2 coupon.',
  files:['cart.js','checkout.js'],lines:['total -= coupon','total -= coupon'],label:'Duplicate edit',problem:'The coupon applies twice',desc:'Customers pay $8 instead of $10. Choose which change to keep.',summ:'Identical edits in two files trigger a local overlap warning.',discount:2},
 {name:'Hidden duplicate',icon:'SquareCode',title:'Different code.',accent:'Same effect.',intro:'Two agents wrote the same $3 discount in different ways. Will a local check catch it?',
  files:['pricing.js','summary.js'],lines:['total -= voucher','total += -voucher'],label:'Review needed',problem:'Local checks missed a duplicate',desc:'The $3 voucher runs twice. Compare the total with the expected $9.',summ:'The paths and the changed lines differ. The total reveals the mistake to a human reviewer.',discount:3},
 {name:'Shared file',icon:'FileCode2',title:'One file.',accent:'Two safe edits.',intro:'Two independent pull requests touch the same file. Should that stop the order from shipping?',
 files:['order.js','order.js'],lines:['const coupon = 2','const shipping = 3'],label:'Shared path',problem:'The file matches. The edits differ.',desc:'One change sets a discount and the other adds shipping. Both belong in the order.',summ:'These independent contributions share a path. Current RELAY blocks confirmation on overlap. Try a proposed exception for this pair only.',discount:2,shared:true}
]
