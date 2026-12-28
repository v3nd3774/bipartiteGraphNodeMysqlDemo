import React, { useState } from 'react';
import OverlayTrigger from 'react-bootstrap/OverlayTrigger';
import Popover from 'react-bootstrap/Popover';

// Example image for a drawer setting, e.g. helpImage('rhs-sort', 'label diversity') -> .../help/rhs-sort-label-diversity.png
export function helpImage(group, option) {
  const slug = String(option).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${process.env.PUBLIC_URL || ''}/help/${group}-${slug}.png`;
}

function HelpImage({ src, alt }) {
  const [missing, setMissing] = useState(false);
  if (!src || missing) return null;
  return <img className="config-help-image" src={src} alt={alt} onError={() => setMissing(true)} />;
}

// "?" icon next to a drawer setting; its popover explains the setting, can list every option with the current one
// highlighted, and shows an example screenshot of the current choice.
export default function ConfigHelp({ id, title, children, options, current, image }) {
  const popover = (
    <Popover id={id} className="config-help">
      <Popover.Header as="h6">{title}</Popover.Header>
      <Popover.Body>
        {children}
        {options && (
          <dl className="config-help-options">
            {Object.entries(options).map(([name, text]) => (
              <div key={name} className={name === current ? 'current' : undefined}>
                <dt>{name}{name === current ? ' (selected)' : ''}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        )}
        <HelpImage src={image} alt={`Example: ${current ?? title}`} />
      </Popover.Body>
    </Popover>
  );
  return (
    <OverlayTrigger trigger={['hover', 'focus']} placement="auto" overlay={popover}>
      <span role="img" tabIndex={0} aria-label={`Help: ${title}`} className="help-icon ms-2">?</span>
    </OverlayTrigger>
  );
}
