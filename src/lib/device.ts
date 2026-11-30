/** Describe el dispositivo actual sin datos personales: tipo, sistema y navegador ("Celular · iPhone · Safari"). */
export type DeviceKind = "phone" | "tablet" | "desktop";
export function describeDevice(ua: string = navigator.userAgent, touchPoints: number = navigator.maxTouchPoints ?? 0): { kind: DeviceKind; label: string } {
  let os = "Otro sistema"; let kind: DeviceKind = "desktop";
  if (/iPhone|iPod/.test(ua)) { os = "iPhone"; kind = "phone"; }
  else if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) { os = "iPad"; kind = "tablet"; }
  else if (/Android/.test(ua)) { os = "Android"; kind = /Mobile/.test(ua) ? "phone" : "tablet"; }
  else if (/Windows/.test(ua)) os = "Windows";
  else if (/CrOS/.test(ua)) os = "Chromebook";
  else if (/Macintosh|Mac OS X/.test(ua)) os = "Mac";
  else if (/Linux/.test(ua)) os = "Linux";
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  const type = kind === "phone" ? "Celular" : kind === "tablet" ? "Tablet" : "Computadora";
  return { kind, label: `${type} · ${os} · ${browser}` };
}
