import React from 'react';
import { useApp } from '../context/AppContext';

const PREVIEW_CATEGORIES = [
  { icon: '🧶', label: 'Yarn' },
  { icon: '🪡', label: 'Knitting Needles' },
  { icon: '🪝', label: 'Crochet Hooks' },
  { icon: '📄', label: 'Patterns' },
  { icon: '🎁', label: 'Kits' },
  { icon: '✨', label: 'Accessories' },
];

export default function ShopComingSoonPage() {
  const { handleHover, handleClick, setActiveTab } = useApp();

  return (
    <div className="shop-soon">
      <div className="shop-soon__hero">
        <div className="shop-soon__lock">🔒</div>
        <h1 className="shop-soon__title">Shop — Coming Soon</h1>
        <p className="shop-soon__lead">
          We're weaving the finishing touches on our cosy shop.
          Check back soon for everything you need for your next project.
        </p>
      </div>

      <div className="shop-soon__categories">
        <p className="shop-soon__categories-label">What's on its way</p>
        <div className="shop-soon__grid">
          {PREVIEW_CATEGORIES.map(({ icon, label }) => (
            <div className="shop-soon__card" key={label}>
              <span className="shop-soon__card-icon">{icon}</span>
              <span className="shop-soon__card-label">{label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="shop-soon__cta">
        <p className="shop-soon__cta-text">
          In the meantime, explore our free patterns — hundreds of beautiful projects waiting for you.
        </p>
        <button
          className="button button--primary"
          type="button"
          onMouseEnter={handleHover}
          onClick={() => { handleClick(); setActiveTab('pattern'); }}
        >
          Browse Patterns
        </button>
      </div>
    </div>
  );
}
