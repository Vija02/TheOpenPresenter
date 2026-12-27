/** Added to the URL by Studio for an output it sends over NDI */
const params = new URLSearchParams(window.location.search);

export const isNdiPage = params.get("ndi") === "1";
export const isTransparentPage = params.get("transparent") === "1";
