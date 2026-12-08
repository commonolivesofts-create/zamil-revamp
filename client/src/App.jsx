import { RouterProvider } from 'react-router'
import { router } from '@/app/router.jsx'

export default function App() {
  return (
    <>
      <style>{`@media print {
        @page {
          @top-left {
            content: "";
          }
          @top-right {
            content: "Zamil Digitalization";
            font-size: 9pt;
            font-weight: 600;
            color: #4b5563;
          }
        }
      }`}</style>
      <RouterProvider router={router} />
    </>
  )
}