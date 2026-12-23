// Settings → Interface → Map Preview Opens In: 'last' (the view used last),
// '2d' or '3d'. The app sets it when settings load; MapPreview reads it when
// it mounts. Its own module, so EntityPanel.jsx exports components only.
let mapPreviewDefaultView = 'last';

export const setMapPreviewDefaultView = (v) => { mapPreviewDefaultView = ['2d', '3d'].includes(v) ? v : 'last'; };
export const getMapPreviewDefaultView = () => mapPreviewDefaultView;
