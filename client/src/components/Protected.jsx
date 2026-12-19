import {Navigate} from 'react-router-dom';import {useAuth} from '../context/AuthContext';
export default function Protected({role,children}){const {user,isAuthed}=useAuth();if(!isAuthed)return <Navigate to="/login" replace/>;if(user?.role!==role)return <Navigate to={user?.role==='farmer'?'/farmer':'/vendor'} replace/>;return children;}
