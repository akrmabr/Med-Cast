import React from 'react';import{createRoot}from'react-dom/client';import App from './App';import GuestStudio from './GuestStudio';import './style.css';
// An invitation link opens the guest screen only; the studio is never mounted for guests.
const link=new URLSearchParams(location.hash.slice(1)),invite=link.get('join'),watch=link.get('watch');
createRoot(document.getElementById('root')!).render(<React.StrictMode>{invite?<GuestStudio invite={invite}/>:watch?<GuestStudio invite={watch} audience/>:<App/>}</React.StrictMode>);
if ('serviceWorker' in navigator) { window.addEventListener('load', () => { void navigator.serviceWorker.register(new URL('sw.js', document.baseURI), { scope: new URL('.', document.baseURI).pathname }).catch(() => undefined); }); }
