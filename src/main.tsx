import React from 'react';import{createRoot}from'react-dom/client';import App from './App';import GuestStudio from './GuestStudio';import './style.css';
// An invitation link opens the guest screen only; the studio is never mounted for guests.
const invite=new URLSearchParams(location.hash.slice(1)).get('join');
createRoot(document.getElementById('root')!).render(<React.StrictMode>{invite?<GuestStudio invite={invite}/>:<App/>}</React.StrictMode>);
if ('serviceWorker' in navigator) { window.addEventListener('load', () => { void navigator.serviceWorker.register(new URL('sw.js', document.baseURI), { scope: new URL('.', document.baseURI).pathname }).catch(() => undefined); }); }
