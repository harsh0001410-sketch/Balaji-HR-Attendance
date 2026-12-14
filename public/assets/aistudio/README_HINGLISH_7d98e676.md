# Balaji HR Attendance Generator — Browser Edition

## Kya badla?
- Python/Flask server hata diya gaya hai.
- Attendance source aur HR template dono browser mein process hote hain.
- Biometric workbook website/server par upload nahi hoti.
- Source `.xls` ya `.xlsx`; HR template `.xlsx`.
- Output HR template ke Sheet1/Sheet2 ko use karta hai.
- Employee matching strictly Employee Code se hoti hai. Alag Employee Codes ko kabhi merge nahi kiya jata.
- In-Time/Out-Time transfer hote hain. Daily Total/status cells blank rehte hain.
- Existing formula cells preserve hote hain; Penalty/Remark manual cells blank kiye jaate hain.
- Sheet1 ka S. No. automatic 1 se continuous renumber hota hai; purane gaps/duplicate numbers correct hote hain.
- Report month template ke A1 date se auto-select hota hai; zarurat par HR manually month change kar sakti hai.
- Output workbook mein professional navy/teal headers, soft row shading, weekend highlighting, readable fonts, freeze panes aur landscape print layout apply hota hai.
- Employee count hardcoded nahi hai: template mein jitne 3-row employee blocks honge, utne process honge. 50/100 employees ke liye HR template mein naye employee blocks aur unke formulas/styles add hone chahiye. Is version mein separate Employee Master se automatic row creation abhi included nahi hai.

## HR har mahine kya karegi?
1. Website open kare.
2. Biometric Work Duration Report select kare.
3. HR ki current Monthly Status Report `.xlsx` template select kare.
4. Template select karne par month auto-fill hoga; zarurat ho to month change kare.
5. Generate Monthly Excel click kare.
6. Download karke Excel mein verify kare.

## Local test
Folder ke andar terminal/PowerShell kholkar:

```powershell
py -m http.server 8080
```

Browser mein `http://localhost:8080` kholein. Internet required hai kyunki SheetJS aur ExcelJS libraries CDN se load hoti hain. Files processing browser ke andar hoti hai.

## Firebase Hosting deploy (free static hosting target)
1. Firebase Console mein **naya project** banayein. Existing `balaji-b2b47` project ko select mat karein, kyunki usmein doosri app host ho sakti hai.
2. Node.js install ho, phir PowerShell mein:

```powershell
npm install -g firebase-tools
firebase login
firebase init hosting
```

3. Project select karein: naya project.
4. Public directory: `.` (dot)
5. Single-page app rewrite: `No`
6. GitHub automatic deploy: optional / `No` for first deployment.
7. Firebase init se jo `firebase.json` bana hai, use is folder ke supplied `firebase.json` se replace karein. `.firebaserc.example` ko `.firebaserc` bana kar project ID fill karein.
8. Deploy:

```powershell
firebase deploy --only hosting
```

Firebase Hosting is static file hosting only. Is project mein koi server-side function ya attendance-file upload endpoint nahi hai.

## Privacy note
- Hosting par sirf HTML/CSS/JS aur configuration files upload karein.
- Kisi employee ka actual attendance dump, output workbook, ya populated HR template GitHub par upload na karein.
- HR template upload karte waqt browser mein hi read hota hai; app usko network request se send nahi karti.
- Is static app mein client-side password ko secure authentication nahi maana ja sakta. App link jiske paas hoga woh interface open kar sakta hai. Sensitive roster template HR ke paas hi rahe.

## Important testing
May 2026 sample files se source parsing aur Python reference generator ka test kiya gaya: 43 template employees mein 41 biometric matches mile; Atul Gaur (69676) aur Fulchand (66605) ke source records nahi mile. Unke joining dates available nahi the, isliye unko auto-exclude karne ka assumption nahi kiya gaya.

Browser export ExcelJS use karta hai. JavaScript syntax aur ZIP package validate kiye gaye hain; final browser-generated workbook ko HR ke Excel 2019 mein ek baar verify karna zaroori hai. ExcelJS formulas ko calculate nahi karta; formulas workbook mein preserve hote hain aur Excel kholne par recalculate hone ke liye mark kiye jaate hain. Deployment se pehle browser se nikle output ko Excel 2019 mein verify karein.
