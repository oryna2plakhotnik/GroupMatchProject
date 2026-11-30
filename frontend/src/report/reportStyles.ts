// Стилі самодостатнього звіту: власні класи, без Tailwind і зовнішніх ресурсів (епік 6, §6.7).
// Кольори — світла схема для читання й друку; семантичні ролі відповідають `frontend/tailwind.config.js` (ok, warn, err, info, neu).
export const REPORT_CSS = `
*{box-sizing:border-box}
body{margin:0;padding:24px 16px;background:#fff;color:#1b2333;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
main{max-width:960px;margin:0 auto}
h1{font-size:26px;line-height:1.3;margin:0 0 8px}
h2{font-size:20px;margin:32px 0 12px;padding-bottom:6px;border-bottom:1px solid #c8cedb}
h3{font-size:16px;margin:20px 0 6px}
h4{font-size:14px;margin:14px 0 4px}
p{margin:6px 0}
ul{margin:6px 0;padding-left:20px}
.muted{color:#505a6e}
.box{border:1px solid #c8cedb;border-radius:8px;padding:12px 14px;margin:10px 0}
.box.ok{background:#eaf7ee;border-color:#9fd2ae}
.box.warn{background:#fff6e0;border-color:#e0c37a}
.box.info{background:#eef2ff;border-color:#b3c0ee}
.chip{display:inline-block;border:1px solid #c8cedb;border-radius:999px;padding:0 10px;font-size:13px;margin:0 6px 2px 0;background:#f3f5f9}
.chip.ok{background:#eaf7ee;border-color:#9fd2ae}
.chip.warn{background:#fff6e0;border-color:#e0c37a}
.chip.man{background:#f1ebff;border-color:#bfaee8}
table{width:100%;border-collapse:collapse;font-size:14px;margin:8px 0}
th,td{border:1px solid #c8cedb;padding:6px 8px;text-align:left;vertical-align:top}
th{background:#f3f5f9}
.day{margin:10px 0}
.day ul{list-style:none;padding:0}
.day li{border:1px solid #c8cedb;border-radius:6px;padding:6px 10px;margin:4px 0}
.day li.over{border-color:#e0c37a;background:#fff6e0}
@media print{body{padding:0}h2{break-after:avoid}.box,tr,li{break-inside:avoid}}
`.trim();
