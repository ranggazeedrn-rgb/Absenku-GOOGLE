const fs = require('fs');

function makeLogoSvg({
  darkColor = '#047857',
  lightColor = '#10B981',
  viewBoxSize = 256,
  scale = 0.78,
  title = 'AbsenKu',
  id = 'absenku-logo',
}) {
  const tx = (x) => +(128 + (x - 256) * scale).toFixed(2);
  const ty = (y) => +(128 + (y - 255.5) * scale).toFixed(2);
  const ts = (d) => +(d * scale).toFixed(2);

  const cx = 256, cy = 166, R = 49, holeR = 19.5;
  const footY = 394;
  const legOuterBottomX = 107;
  const legW = 55;
  const footR = 10;

  function leftTangent(px, py) {
    const dx = px - cx, dy = py - cy;
    const d = Math.hypot(dx, dy);
    const phi = Math.atan2(dy, dx);
    const alpha = Math.acos(R / d);
    const t = phi + alpha;
    return [cx + R * Math.cos(t), cy + R * Math.sin(t)];
  }
  const [tlx, tly] = leftTangent(legOuterBottomX, 386);
  const slope = (legOuterBottomX - tlx) / (386 - tly);
  const outerXAtY = (y) => tlx + slope * (y - tly);
  const innerXAtY = (y) => outerXAtY(y) + legW;
  const rightOuterXAtY = (y) => 2 * cx - outerXAtY(y);
  const rightInnerXAtY = (y) => 2 * cx - innerXAtY(y);
  const [trx, try_] = [2 * cx - tlx, tly];

  const tipY = 248;
  const tipR = 8;
  const tipCy = tipY - tipR;
  function pinSideTangent(sign) {
    const dy = tipCy - cy;
    const sinA = (R - tipR) / dy;
    const cosA = Math.sqrt(1 - sinA * sinA);
    return {
      top: [cx + sign * R * cosA, cy + R * sinA],
      bot: [cx + sign * tipR * cosA, tipCy + tipR * sinA],
    };
  }
  const pinL = pinSideTangent(-1);
  const pinR = pinSideTangent(1);

  function intersectLineSegWithLegInner(pA, pB) {
    const mSeg = (pB[0] - pA[0]) / (pB[1] - pA[1]);
    const y = (innerXAtY(0) - pA[0] + mSeg * pA[1]) / (mSeg - slope);
    return [innerXAtY(y), y];
  }
  const [pinLegJoinX, pinLegJoinY] = intersectLineSegWithLegInner(pinL.top, pinL.bot);
  const [rPinJoinX, rPinJoinY] = [2 * cx - pinLegJoinX, pinLegJoinY];

  function roundedCorner(a, b, c, r) {
    const v1 = [a[0] - b[0], a[1] - b[1]];
    const v2 = [c[0] - b[0], c[1] - b[1]];
    const l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
    const u1 = [v1[0] / l1, v1[1] / l1], u2 = [v2[0] / l2, v2[1] / l2];
    const dot = Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]));
    const ang = Math.acos(dot);
    const dist = Math.min(r / Math.tan(ang / 2), l1 * 0.45, l2 * 0.45);
    return {
      s: [b[0] + u1[0] * dist, b[1] + u1[1] * dist],
      e: [b[0] + u2[0] * dist, b[1] + u2[1] * dist],
    };
  }

  function intersectSum(xFn, targetSum) {
    let y = 250;
    for (let i = 0; i < 30; i++) y -= (xFn(y) + y - targetSum) * 0.5;
    return [xFn(y), y];
  }

  const cTopSum = 586;
  const cBotSum = 654;
  const cLeftBotDiff = -142;
  const cLeftTopDiff = -74;
  const cPeakDiff = 155;
  const capR = 9;
  const vOutR = 11;

  const p1 = [(cTopSum + cPeakDiff) / 2, (cTopSum - cPeakDiff) / 2];
  const p2 = [(cBotSum + cPeakDiff) / 2, (cBotSum - cPeakDiff) / 2];
  const vIn = [(cTopSum + cLeftTopDiff) / 2, (cTopSum - cLeftTopDiff) / 2];
  const vOut = [(cBotSum + cLeftBotDiff) / 2, (cBotSum - cLeftBotDiff) / 2];

  function intersectDiffWithInner(targetDiff) {
    let y = 300;
    for (let i = 0; i < 30; i++) y += (innerXAtY(y) - (y + targetDiff)) * 0.5;
    return [innerXAtY(y), y];
  }
  const [liTopX, liTopY] = intersectDiffWithInner(cLeftTopDiff);
  const [liBotX, liBotY] = intersectDiffWithInner(cLeftBotDiff);

  const mintCutSum = 566;
  const [urOutCutX, urOutCutY] = intersectSum(rightOuterXAtY, mintCutSum);
  const [urInCutX, urInCutY] = intersectSum(rightInnerXAtY, mintCutSum);

  // Upper-right mint leg tucks deeply INSIDE the dark pin head circle (centered at cx, cy),
  // and the mask cleanly punches the circular transparent hole through the entire mark!
  // Zero sliver, zero ear, zero anti-aliasing seam at ANY zoom level!
  const upperRightMintPath = [
    `M ${tx(trx)} ${ty(try_)}`,
    `L ${tx(urOutCutX)} ${ty(urOutCutY)}`,
    `L ${tx(urInCutX)} ${ty(urInCutY)}`,
    `L ${tx(rPinJoinX)} ${ty(rPinJoinY)}`,
    `L ${tx(cx + 4)} ${ty(cy)}`,
    `Z`,
  ].join(' ');

  const [lrOutTopX, lrOutTopY] = intersectSum(rightOuterXAtY, cBotSum - 2);
  const [lrInTopX, lrInTopY] = intersectSum(rightInnerXAtY, cBotSum - 2);
  const rOutBot = [rightOuterXAtY(footY), footY];
  const rInBot = [rightInnerXAtY(footY), footY];
  const rOutCorner = roundedCorner([lrOutTopX, lrOutTopY], rOutBot, rInBot, footR);
  const rInCorner = roundedCorner(rOutBot, rInBot, [lrInTopX, lrInTopY], footR);
  const darkRightFootPath = [
    `M ${tx(lrOutTopX)} ${ty(lrOutTopY)}`,
    `L ${tx(rOutCorner.s[0])} ${ty(rOutCorner.s[1])}`,
    `Q ${tx(rOutBot[0])} ${ty(rOutBot[1])} ${tx(rOutCorner.e[0])} ${ty(rOutCorner.e[1])}`,
    `L ${tx(rInCorner.s[0])} ${ty(rInCorner.s[1])}`,
    `Q ${tx(rInBot[0])} ${ty(rInBot[1])} ${tx(rInCorner.e[0])} ${ty(rInCorner.e[1])}`,
    `L ${tx(lrInTopX)} ${ty(lrInTopY)}`,
    `Z`,
  ].join(' ');

  const cP1 = roundedCorner(vIn, p1, p2, capR);
  const cP2 = roundedCorner(p1, p2, vOut, capR);
  const cOutV = roundedCorner(p2, vOut, [liBotX, liBotY], vOutR);
  const chkPath = [
    `M ${tx(liTopX - 8)} ${ty(liTopY - 8)}`,
    `L ${tx(vIn[0])} ${ty(vIn[1])}`,
    `L ${tx(cP1.s[0])} ${ty(cP1.s[1])}`,
    `Q ${tx(p1[0])} ${ty(p1[1])} ${tx(cP1.e[0])} ${ty(cP1.e[1])}`,
    `L ${tx(cP2.s[0])} ${ty(cP2.s[1])}`,
    `Q ${tx(p2[0])} ${ty(p2[1])} ${tx(cP2.e[0])} ${ty(cP2.e[1])}`,
    `L ${tx(cOutV.s[0])} ${ty(cOutV.s[1])}`,
    `Q ${tx(vOut[0])} ${ty(vOut[1])} ${tx(cOutV.e[0])} ${ty(cOutV.e[1])}`,
    `L ${tx(liBotX - 8)} ${ty(liBotY - 8)}`,
    `Z`,
  ].join(' ');

  const lOutBot = [outerXAtY(footY), footY];
  const lInBot = [innerXAtY(footY), footY];
  const lOutCorner = roundedCorner([tlx, tly], lOutBot, lInBot, footR);
  const lInCorner = roundedCorner(lOutBot, lInBot, [pinLegJoinX, pinLegJoinY], footR);
  const darkLeftAndPinPath = [
    `M ${tx(tlx)} ${ty(tly)}`,
    `A ${ts(R)} ${ts(R)} 0 1 1 ${tx(pinR.top[0])} ${ty(pinR.top[1])}`,
    `L ${tx(pinR.bot[0])} ${ty(pinR.bot[1])}`,
    `A ${ts(tipR)} ${ts(tipR)} 0 0 1 ${tx(pinL.bot[0])} ${ty(pinL.bot[1])}`,
    `L ${tx(pinLegJoinX)} ${ty(pinLegJoinY)}`,
    `L ${tx(lInCorner.e[0])} ${ty(lInCorner.e[1])}`,
    `Q ${tx(lInBot[0])} ${ty(lInBot[1])} ${tx(lInCorner.s[0])} ${ty(lInCorner.s[1])}`,
    `L ${tx(lOutCorner.e[0])} ${ty(lOutCorner.e[1])}`,
    `Q ${tx(lOutBot[0])} ${ty(lOutBot[1])} ${tx(lOutCorner.s[0])} ${ty(lOutCorner.s[1])}`,
    `Z`,
  ].join(' ');

  const maskId = `m-${id}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" width="${viewBoxSize}" height="${viewBoxSize}" fill="none" role="img" aria-labelledby="${id}">
  <title id="${id}">${title}</title>
  <defs>
    <mask id="${maskId}">
      <rect width="${viewBoxSize}" height="${viewBoxSize}" fill="#fff"/>
      <circle cx="${tx(cx)}" cy="${ty(cy)}" r="${ts(holeR)}" fill="#000"/>
    </mask>
  </defs>
  <g mask="url(#${maskId})">
    <path fill="${lightColor}" d="${upperRightMintPath}"/>
    <path fill="${darkColor}" d="${darkRightFootPath}"/>
    <path fill="${lightColor}" d="${chkPath}"/>
    <path fill="${darkColor}" d="${darkLeftAndPinPath}"/>
  </g>
</svg>
`;
}

fs.writeFileSync('public/logo.svg', makeLogoSvg({
  darkColor: '#047857',
  lightColor: '#10B981',
  scale: 0.78,
  title: 'AbsenKu — Sistem Absensi PKL Universitas Mayasari Bakti',
  id: 't-absenku-logo',
}));
fs.writeFileSync('public/logo-notile.svg', makeLogoSvg({
  darkColor: '#047857',
  lightColor: '#10B981',
  scale: 0.78,
  title: 'AbsenKu',
  id: 't-absenku-notile',
}));
fs.writeFileSync('public/logo-white.svg', makeLogoSvg({
  darkColor: '#FFFFFF',
  lightColor: '#34D399',
  scale: 0.78,
  title: 'AbsenKu',
  id: 't-absenku-white',
}));
fs.writeFileSync('public/favicon.svg', makeLogoSvg({
  darkColor: '#047857',
  lightColor: '#10B981',
  scale: 0.80,
  title: 'AbsenKu',
  id: 't-absenku-favicon',
}));
console.log('Rebuilt flawless SVGs with clean transparent hole mask!');
