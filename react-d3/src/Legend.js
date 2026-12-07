import React, {useContext} from 'react';
import Button from 'react-bootstrap/Button';
import Form from 'react-bootstrap/Form';
import { GraphContext } from './GraphContext';

// With `onToggle`, each label is a toggle button that selects the statements whose consensus square has that
// label (and optionally the labelers who chose it most); otherwise the legend is a plain color key.
export default function Legend ({ selectedLabels = [], onToggle, includeLabelers, onIncludeLabelersChange }) {
    var [config] = useContext(GraphContext)

    return (
          <div className="mb-2">
            Drag the graph to orient the right hand side labels to be more readable.
            Zooming with the mouse wheel will zoom the y axis and move the right hand side labels. <br/>
            {onToggle ? "Click a label to select the statements with that consensus: " : <>With default settings,&nbsp;</>}
            {config.uniqueLabels.map(item => {
                const color = config['colorScale'](item)
                if (!onToggle) {
                    return (<span className="item-span" key={item}>
                      {item} as <span style={{ backgroundColor: color }}>____</span>&nbsp;
                    </span>)
                }
                const active = selectedLabels.includes(String(item))
                return (
                  <Button
                    key={item}
                    size="sm"
                    className="me-2 mb-1"
                    aria-pressed={active}
                    title={active ? `Deselect ${item}` : `Select ${item}`}
                    onClick={() => onToggle(String(item))}
                    style={{
                      backgroundColor: active ? color : 'white',
                      borderColor: color,
                      borderWidth: 2,
                      color: active ? 'white' : 'black',
                      fontWeight: active ? 'bold' : 'normal',
                    }}
                  >
                    <span style={{ display: 'inline-block', width: 12, height: 12, marginRight: 6, backgroundColor: color, border: '1px solid white' }}></span>
                    {item}{active ? " \u2713" : ""}
                  </Button>
                )
                })}
            {onToggle && (
              <Form.Check
                inline
                type="switch"
                id="legend-include-labelers"
                className="ms-2"
                label="also select labelers whose most chosen label matches"
                checked={includeLabelers}
                onChange={e => onIncludeLabelersChange(e.target.checked)}
              />
            )}
          </div>)
}
