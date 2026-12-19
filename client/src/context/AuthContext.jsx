import {createContext,useContext,useMemo,useState} from 'react';
const C=createContext(null);
export function AuthProvider({children}){const [user,setUser]=useState(()=>{try{return JSON.parse(localStorage.getItem('_a_user'))}catch{return null}});const [token,setToken]=useState(()=>localStorage.getItem('KishanMitra_token'));
const value=useMemo(()=>({user,token,isAuthed:!!token,login:(u,t)=>{setUser(u);setToken(t);localStorage.setItem('_a_user',JSON.stringify(u));localStorage.setItem('KishanMitra_token',t)},logout:()=>{setUser(null);setToken(null);localStorage.removeItem('_a_user');localStorage.removeItem('KishanMitra_token')}}),[user,token]);
return <C.Provider value={value}>{children}</C.Provider>}
export const useAuth=()=>useContext(C);
