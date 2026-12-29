import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchPublicPageBySlug } from '../services/api';

const renderSafeContentBlocks = (content) => {
  const trimmed = typeof content === 'string' ? content.trim() : '';
  if (!trimmed) {
    return <p className="text-muted mb-0">No content available for this page yet.</p>;
  }

  const blocks = trimmed.split(/\r?\n\s*\r?\n/);

  return blocks.map((block, index) => {
    const lines = block
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter((line) => line.trim().length > 0);

    if (lines.length === 0) {
      return null;
    }

    if (lines.length === 1) {
      const headingMatch = lines[0].match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const text = headingMatch[2];
        if (level === 1) {
          return (
            <h2 key={index} className="h4 fw-600 mt-4 mb-3 text-black">
              {text}
            </h2>
          );
        }
        if (level === 2) {
          return (
            <h3 key={index} className="h5 fw-600 mt-4 mb-2 text-black">
              {text}
            </h3>
          );
        }
        return (
          <h4 key={index} className="h6 fw-600 mt-3 mb-2 text-black">
            {text}
          </h4>
        );
      }
    }

    const isBulletList = lines.every((line) => /^[-*]\s+/.test(line.trim()));
    if (isBulletList) {
      return (
        <ul key={index} className="mb-3 ps-4">
          {lines.map((line, itemIndex) => (
            <li key={itemIndex} className="mb-1 line-height-24 text-black">
              {line.trim().replace(/^[-*]\s+/, '')}
            </li>
          ))}
        </ul>
      );
    }

    return (
      <p
        key={index}
        className="mb-3 line-height-24 text-black"
        style={{ whiteSpace: 'pre-line' }}
      >
        {lines.join('\n')}
      </p>
    );
  });
};

const CmsPage = () => {
  const { slug } = useParams();
  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;

    const loadPage = async () => {
      setLoading(true);
      setNotFound(false);
      setError(null);
      setPage(null);

      try {
        const result = await fetchPublicPageBySlug(slug);
        if (!active) return;

        if (!result) {
          setNotFound(true);
          return;
        }

        setPage(result);
      } catch (err) {
        if (!active) return;
        console.error('Failed to fetch CMS page:', err);
        setError('Failed to load this page. Please try again later.');
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadPage();
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!page) return undefined;

    const previousTitle = document.title;
    const seoTitle = page.seo?.title?.trim();
    document.title = seoTitle || page.title || previousTitle;

    const metaDescriptionEl = document.querySelector('meta[name="description"]');
    const previousDescription = metaDescriptionEl?.getAttribute('content') ?? null;
    const seoDescription = page.seo?.description?.trim();
    if (metaDescriptionEl && seoDescription) {
      metaDescriptionEl.setAttribute('content', seoDescription);
    }

    return () => {
      document.title = previousTitle;
      if (metaDescriptionEl && seoDescription && previousDescription !== null) {
        metaDescriptionEl.setAttribute('content', previousDescription);
      }
    };
  }, [page]);

  if (loading) {
    return (
      <section className="section-padding">
        <div className="container py-5 text-center">
          <div className="spinner-border text-dark" role="status">
            <span className="visually-hidden">Loading page...</span>
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="section-padding">
        <div className="container py-5">
          <div className="alert alert-danger" role="alert">
            {error}
          </div>
          <Link to="/" className="ff-btn ff-btn-outline-dark ff-btn-small d-inline-block text-decoration-none mt-2">
            Return to Home
          </Link>
        </div>
      </section>
    );
  }

  if (notFound || !page) {
    return (
      <section className="section-padding">
        <div className="container py-5 text-center">
          <h1 className="h3 fw-600 text-black mb-3">Page Not Found</h1>
          <p className="text-muted mb-4">
            The page you requested does not exist or is not currently published.
          </p>
          <Link to="/" className="ff-btn ff-btn-fill-dark ff-btn-small d-inline-block text-decoration-none">
            Back to Home
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="section-padding">
      <div className="container py-4">
        <div className="breadcrum d-flex align-items-center flex-wrap gap-2 mb-4">
          <Link to="/" className="text-decoration-none text-dark">
            Home
          </Link>
          <span>&gt;</span>
          <span className="fw-semibold text-dark">{page.title}</span>
        </div>

        <div className="section-head mb-4">
          <h1>{page.title}</h1>
          <div className="section-head-underline mt-2" />
        </div>

        {page.excerpt && (
          <p className="lead text-muted mb-4">{page.excerpt}</p>
        )}

        <article className="py-2">
          {renderSafeContentBlocks(page.content)}
        </article>
      </div>
    </section>
  );
};

export default CmsPage;
