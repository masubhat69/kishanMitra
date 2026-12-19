import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import Marketplace from './pages/Marketplace';
import AiAssistant from './pages/AiAssistant';
import AiConversation from './pages/AiConversation';
import NotFound from './pages/NotFound';
import { AuthPage } from './pages/Auth';
import { Farmer, Vendor, VendorRequests } from './pages/Dashboards';
import Listing from './pages/Listing';
import Checkout from './pages/Checkout';
import { Impact, About, Contact, Payment } from './pages/Public';
import Protected from './components/Protected';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/marketplace" element={<Marketplace />} />
        <Route path="/ai" element={<AiAssistant />} />
        <Route path="/ai/voice" element={<AiConversation />} />
        <Route path="/register" element={<AuthPage register />} />
        <Route path="/login" element={<AuthPage />} />
        <Route path="/farmer" element={<Protected role="farmer"><Farmer /></Protected>} />
        <Route path="/vendor" element={<Protected role="vendor"><Vendor /></Protected>} />
        <Route path="/vendor/requests" element={<Protected role="vendor"><VendorRequests /></Protected>} />
        <Route path="/listing/:id" element={<Listing />} />
        <Route path="/checkout/:id" element={<Protected role="vendor"><Checkout /></Protected>} />
        <Route path="/impact" element={<Impact />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/payment-success" element={<Payment success />} />
        <Route path="/payment-failed" element={<Payment />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
