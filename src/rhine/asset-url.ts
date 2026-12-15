export const assetUrl = (path: string) =>
  `${import.meta.env.BASE_URL.replace(/\/$/, '')}/rhine/${path}`
