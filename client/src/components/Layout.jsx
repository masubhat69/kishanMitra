import {useEffect,useState} from 'react';
import { Outlet } from 'react-router-dom';
import {io} from 'socket.io-client';
import Navbar from './Navbar';
import Footer from './Footer';
import {useAuth} from '../context/AuthContext';
export default function Layout() {
  const {user}=useAuth();const [notice,setNotice]=useState('');
  useEffect(()=>{const socket=io({transports:['websocket','polling']});if(user?.id)socket.emit('join',user.id);socket.on('listing:new',d=>{setNotice(`New ${d.crop} listing added in ${d.district}.`);setTimeout(()=>setNotice(''),6000)});socket.on('order:updated',()=>{setNotice('A new order update is available.');setTimeout(()=>setNotice(''),6000)});return()=>socket.disconnect()},[user?.id]);
  return <div className="app-shell"><div className="bg-glow bg-glow-a" aria-hidden="true"/><div className="bg-glow bg-glow-b" aria-hidden="true"/><Navbar/>{notice&&<div className="live-notice" role="status">🔔 {notice}<button onClick={()=>setNotice('')} aria-label="Dismiss">×</button></div>}<main className="main"><Outlet/></main><Footer/></div>;
}
