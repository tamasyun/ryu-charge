import './App.css'
import AppProviders from './app/providers/AppProviders'
import CampusScreen from './app/CampusScreen'

export default function App() {
  return (
    <AppProviders>
      <CampusScreen />
    </AppProviders>
  )
}
