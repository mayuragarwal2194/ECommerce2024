import React, { useState, useEffect } from 'react';
import './Hamburger.css';
import { fetchPublicNavigation, fetchCategories } from '../../../services/api';
import { toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { Link } from 'react-router-dom';
import { isAuthenticated } from '../../Utils/utils';
import NavItemLink from '../NavItemLink';

const MAX_MOBILE_NAV_DEPTH = 8;

const STATIC_NAV_ROUTES = {
  home: '/',
  'about us': '/about',
  about: '/about',
  'contact us': '/contact',
  contact: '/contact',
};

const mapCategoryTreeToNavItems = (nodes = [], depth = 0) =>
  nodes.map((cat) => {
    const lowerName = (cat.name || '').toLowerCase().trim();
    const isStaticRoot =
      depth === 0 && Object.prototype.hasOwnProperty.call(STATIC_NAV_ROUTES, lowerName);
    return {
      _id: cat._id,
      label: cat.name,
      resolvedUrl: isStaticRoot ? STATIC_NAV_ROUTES[lowerName] : `/c/${cat.slug || cat._id}`,
      children: isStaticRoot ? [] : mapCategoryTreeToNavItems(cat.children || [], depth + 1),
    };
  });

const Hamburger = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTopCategory, setActiveTopCategory] = useState(null);
  const [expandedNestedIds, setExpandedNestedIds] = useState({});
  const [navItems, setNavItems] = useState([]);

  const loadNavigation = async () => {
    try {
      const mobileNav = (await fetchPublicNavigation('mobile')) || (await fetchPublicNavigation('header'));
      if (mobileNav && Array.isArray(mobileNav.items) && mobileNav.items.length > 0) {
        setNavItems(mobileNav.items);
        return;
      }
      const categoryTree = await fetchCategories({ tree: true, activeOnly: true });
      setNavItems(mapCategoryTreeToNavItems(Array.isArray(categoryTree) ? categoryTree : []));
    } catch (error) {
      console.error('Error fetching navigation:', error);
      toast.error('Failed to fetch navigation. Please try again later.');
    }
  };

  useEffect(() => {
    loadNavigation();
  }, []);

  const toggleMenu = () => {
    setIsOpen(!isOpen);

    if (!isOpen) {
      document.body.classList.add('no-scroll'); // Disable body scroll
    } else {
      document.body.classList.remove('no-scroll'); // Enable body scroll
    }
  };

  const closeMenu = () => {
    setIsOpen(false);
    document.body.classList.remove('no-scroll'); // Re-enable body scroll
  };


  const handleTopCategoryClick = (topId) => {
    setActiveTopCategory(activeTopCategory === topId ? null : topId);
    setExpandedNestedIds({});
  };

  const handleNestedCategoryClick = (nestedId, e) => {
    e.stopPropagation();
    setExpandedNestedIds((prev) => ({
      ...prev,
      [nestedId]: !prev[nestedId],
    }));
  };

  const renderNestedItems = (items = [], depth = 1, visitedIds = new Set()) => {
    if (!Array.isArray(items) || depth > MAX_MOBILE_NAV_DEPTH) {
      return null;
    }

    return items.map((child) => {
      if (!child || !child._id) {
        return null;
      }
      const childId = String(child._id);
      if (visitedIds.has(childId)) {
        return null;
      }

      const nextVisited = new Set(visitedIds);
      nextVisited.add(childId);

      const subChildren = Array.isArray(child.children) ? child.children : [];
      if (subChildren.length === 0 || depth === MAX_MOBILE_NAV_DEPTH) {
        if (depth === 1) {
          return (
            <div key={childId} className="hamvurger-nav-item py-2">
              <NavItemLink
                to={child.resolvedUrl || child.url || '/'}
                openInNewTab={child.openInNewTab}
                className="text-decoration-none text-capitalize d-block"
                onClick={closeMenu}
              >
                {child.label}
              </NavItemLink>
            </div>
          );
        }
        return (
          <NavItemLink
            key={childId}
            to={child.resolvedUrl || child.url || '/'}
            openInNewTab={child.openInNewTab}
            className="child-option text-decoration-none d-block"
            onClick={closeMenu}
          >
            {child.label}
          </NavItemLink>
        );
      }

      const isExpanded = Boolean(expandedNestedIds[childId]);
      return (
        <div key={childId} className="hamvurger-nav-item">
          <div className="select py-2" onClick={(e) => handleNestedCategoryClick(childId, e)}>
            <span className="text-capitalize">{child.label}</span>
            <svg xmlns="http://www.w3.org/2000/svg" className={`${isExpanded ? 'rotate' : ''}`} width="1em" height="1em" viewBox="0 0 24 24">
              <path fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="m6 9l6 6l6-6" />
            </svg>
          </div>
          <div className={`child-options-list ${isExpanded ? 'active' : ''}`}>
            {renderNestedItems(subChildren, depth + 1, nextVisited)}
          </div>
        </div>
      );
    });
  };

  return (
    <>
      <div className="hamburger d-lg-none flex-1">
        <div className="hamburger-icon" onClick={toggleMenu}>
          <svg
            aria-hidden="true"
            focusable="false"
            role="presentation"
            className="icon icon-hamburger hamburger-icon"
            viewBox="0 0 64 64"
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
          >
            <title>icon-hamburger</title>
            <path
              d="M7 15h51M7 32h43M7 49h51"
              stroke="currentColor"
              fill="none"
              strokeWidth="3"
            />
          </svg>
        </div>
        <div className={`hamburger-menu ${isOpen ? 'open' : ''}`}>
          <div className="border-bottom mb-3">
            <div className="container">
              <div className="hamburger-header d-flex align-items-center justify-content-center py-12">
                <div className="ham-store-logo-wrapper">
                  <Link to="/" aria-label="Visit Homepage" className="ham-store-logo d-block text-decoration-none" onClick={closeMenu}>
                    <img src="./images/logo_marwar.png" className="w-100 h-100" alt="Store Logo" />
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <div className="hamburger-navs px-12">
            {Array.isArray(navItems) &&
              navItems.map((item) => {
                if (!item || !item._id) {
                  return null;
                }
                const itemId = String(item._id);
                const children = Array.isArray(item.children) ? item.children : [];
                if (children.length === 0) {
                  return (
                    <div key={itemId} className="select-menu py-2">
                      <NavItemLink
                        to={item.resolvedUrl || item.url || '/'}
                        openInNewTab={item.openInNewTab}
                        className="text-decoration-none text-capitalize d-block"
                        onClick={closeMenu}
                      >
                        <span className="topcat text-capitalize">{item.label}</span>
                      </NavItemLink>
                    </div>
                  );
                }

                return (
                  <div key={itemId} className="select-menu py-2">
                    <div className="select" onClick={() => handleTopCategoryClick(itemId)}>
                      <span className={`topcat text-capitalize ${activeTopCategory === itemId && 'active'}`}>
                        {item.label}
                      </span>
                      <svg xmlns="http://www.w3.org/2000/svg" className={`${activeTopCategory === itemId ? 'rotate' : ''}`} width="1em" height="1em" viewBox="0 0 24 24">
                        <path fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="m6 9l6 6l6-6" />
                      </svg>
                    </div>
                    <div className={`options-list ${activeTopCategory === itemId ? 'active' : ''}`}>
                      {renderNestedItems(children, 1, new Set([itemId]))}
                    </div>
                  </div>
                );
              })}
            <ul className='list-unstyled border-top mt-5'>
              <li className='ps-0 py-2'>Shop</li>
              <li className='ps-0 py-2'>About</li>
              <li className='ps-0 py-2'>Blog</li>
              <li className='ps-0 py-2'>
                <Link to={'/contact'} className='text-decoration-none' onClick={closeMenu}>
                  <span className="position-relative">Contact</span>
                </Link>
              </li>
              <li className='ps-0 py-2'>
                <Link to={isAuthenticated() ? '/profile' : '/login'} className='text-decoration-none' onClick={closeMenu}>
                  <span className="position-relative">Login</span>
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="hamburger-overlay" onClick={closeMenu}></div>
      </div>
    </>
  );
};

export default Hamburger;
