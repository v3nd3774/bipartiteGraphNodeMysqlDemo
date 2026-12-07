import {useState, useEffect} from 'react';
import * as d3 from "d3";
import './App.css';
import Graph from './Graph';
import DataTable from './DataTable';
import SummaryStats from './SummaryStats';
import About from './About';
import { GraphContext } from './GraphContext';
import { applySavedConfig, defaultConfig, pickConfigSettings, saveSettings } from './SavedSettings';
import { Tab, Tabs, TabList, TabPanel } from 'react-tabs';
import 'react-tabs/style/react-tabs.css';
import Header from './Header'
import Legend from './Legend'

function App() {
  const [config, setConfig] = useState(() => applySavedConfig(defaultConfig()))
  const savedSettingsJson = JSON.stringify(pickConfigSettings(config))

  // Remember view settings whenever they change (see "Configuration & saved settings" in the README)
  useEffect(() => {
    if (!config.isLoaded) return;
    const timer = setTimeout(() => saveSettings(JSON.parse(savedSettingsJson)), 300);
    return () => clearTimeout(timer);
  }, [config.isLoaded, savedSettingsJson]);

  const header = (<Header/>);


  useEffect(() => {
    // Fetch your initial config data here
    async function initialLoad() {
      // const data = await fetchConfigFromAPI();
        var datalsurl = `${config.data.api.protocol}://${config.data.api.host}:${config.data.api.port}/availabletestingdata`
        var datasetlsresp = await d3.json(datalsurl, function(error, data) {
            return data
        });
        var newConfig = Object.assign({}, config, {sampledatasetnames: datasetlsresp.available_datasets});
        var newestConfig = Object.assign({}, newConfig, {"isLoaded": true});
        setConfig(newestConfig)
    }
    initialLoad();
  }, []); // Run once on mount

  // Only render the tabs once the configuration is loaded
  if (!config.isLoaded) {
    return <div>Initializing Application Configuration...</div>;
  }

  return (
    // Fragment to return graph and graph configuration DOM elements
    // https://react.dev/reference/react/Fragment#fragment
    <GraphContext.Provider value={[config, setConfig]}>
      {header}
      <Tabs component={header}>
        <TabList>
          <Tab>Graph</Tab>
          <Tab>Summary Statistics</Tab>
          <Tab>Table</Tab>
          <Tab>About</Tab>
        </TabList>
        <TabPanel>
          <Graph/>
        </TabPanel>
        <TabPanel>
          <SummaryStats/>
        </TabPanel>
        <TabPanel>
          <Legend/>
          <DataTable/>
        </TabPanel>
        <TabPanel>
          <About/>
        </TabPanel>
      </Tabs>
    </GraphContext.Provider>
  );
}

export default App;
