import"./index-4YZusShs.js";var e={easy:`Easy`,moderate:`Moderate`,challenging:`Challenging`,serious:`Serious`,technical:`Technical`},t=e=>String(e??``).replace(/[&<>"']/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&apos;`})[e]);function n(n,r,i){let a=r.map((n,a)=>{let o=[`${Math.round(n.heightM)} m`,n.difficulty?e[n.difficulty]:`Not rated`,n.normalRoute?.typicalHours?`Normal route ${n.normalRoute.typicalHours}${/hour|day/i.test(n.normalRoute.typicalHours)?``:` hours`}`:``].filter(Boolean).join(`, `);return`  <wpt lat="${n.lat.toFixed(6)}" lon="${n.lon.toFixed(6)}">
    <ele>${Math.round(n.heightM)}</ele>
    <name>${t(r.length>1?`${a+1}. ${n.name}`:n.name)}</name>
    <desc>${t(o)}. Check a current guidebook and forecast.</desc>
    <link href="${t(i(n))}"><text>Mountain Map</text></link>
    <sym>Summit</sym>
  </wpt>`}),o=r.filter(e=>(e.route?.line?.length??0)>1).map(e=>`  <trk>
    <name>${t(`${e.name}: estimated route`)}</name>
    <trkseg>
`+e.route.line.map(([e,t,n])=>`      <trkpt lat="${e}" lon="${t}">${n==null?``:`<ele>${Math.round(n)}</ele>`}</trkpt>`).join(`
`)+`
    </trkseg>
  </trk>`);return`<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Mountain Map" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${t(n)}</name><time>${new Date().toISOString()}</time></metadata>
`+[...a,...o].join(`
`)+`
</gpx>
`}var r=e=>e.normalize(`NFD`).replace(/[\u0300-\u036f]/g,``).replace(/[^A-Za-z0-9]+/g,`-`).replace(/^-|-$/g,``).toLowerCase()||`peaks`;export{r as fileSafe,n as gpxFor};