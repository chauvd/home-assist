import { useState } from 'react';
import type { LightSummary } from '@home-assist/contracts';

export function LightList({ lights }: { lights: LightSummary[] }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const term = query.trim().toLowerCase();
  const shown = lights.filter(
    (l) =>
      (filter === 'all' || l.state === filter) &&
      l.name.toLowerCase().includes(term),
  );
  const on = lights.filter((l) => l.state === 'on').length;
  return (
    <section aria-label="Light readings" className="lightList">
      {lights.length > 1 && (
        <div className="lightSummary">
          <strong>{lights.length} lights</strong>
          <span>
            {on} on &middot; {lights.length - on} off
          </span>
        </div>
      )}
      {lights.length > 1 && (
        <div className="lightTools">
          <input
            type="search"
            aria-label="Find a light"
            placeholder="Find a light"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
          />
          <select
            aria-label="Filter by power"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
            }}
          >
            <option value="all">All states</option>
            <option value="on">On</option>
            <option value="off">Off</option>
          </select>
        </div>
      )}
      <ul
        key={filter + term}
        aria-label="Lights by name"
        tabIndex={lights.length > 1 ? 0 : undefined}
      >
        {shown.map((light, i) => (
          <li key={i}>
            <strong>{light.name}</strong>
            {light.percent !== undefined && (
              <span
                className="lightMeter"
                title={light.name + ' brightness ' + light.percent + '%'}
              >
                <span aria-hidden="true">
                  <i style={{ width: light.percent + '%' }} />
                </span>
                {light.percent}%
              </span>
            )}
            <span
              className={'lightPower ' + light.state}
              title={light.name + ' is ' + light.state}
            >
              {light.state === 'on' ? 'On' : 'Off'}
            </span>
          </li>
        ))}
      </ul>
      {shown.length !== lights.length && (
        <div className="lightMatches" role="status">
          {shown.length
            ? shown.length + ' of ' + lights.length + ' lights'
            : 'No matching lights'}
        </div>
      )}
    </section>
  );
}
