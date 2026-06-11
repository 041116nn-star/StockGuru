import { Switch, Route, Router as WouterRouter } from "wouter";
import Chat from "@/pages/Chat";
import Watchlist from "@/pages/Watchlist";
import Debug from "@/pages/Debug";

function App() {
  return (
    <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
      <Switch>
        <Route path="/" component={Chat} />
        <Route path="/watchlist" component={Watchlist} />
        <Route path="/debug" component={Debug} />
      </Switch>
    </WouterRouter>
  );
}

export default App;
