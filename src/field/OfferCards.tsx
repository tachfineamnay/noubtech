import { offerKinds,priceLabel,type Offer,type OrderView } from '../../shared/offers';
import './vitrine.css';

const FEATURED=3;
export const offerHref=(slug:string,id:string)=>`/${slug}/o/${id}`;
export const offerPhoto=(root:string,offer:Offer)=>`/api${root}/offers/${offer.id}/photo?v=${offer.version}`;

function OfferCard({slug,offer,featured=false}:{slug:string;offer:Offer;featured?:boolean}) {
  const facts=[offer.duration_minutes&&`${offer.duration_minutes} min`,offer.lead_time].filter(Boolean).join(' · ');
  return <a className={'vitrine-card'+(featured?' is-featured':'')} href={offerHref(slug,offer.id)+location.search}>
    {offer.has_photo&&<img src={offerPhoto('/public/'+slug,offer)} alt="" loading="lazy" width="320" height="200"/>}
    <span className="vitrine-card-body">
      <strong>{offer.title}</strong>
      {facts&&<span className="field-muted field-meta-line">{facts}</span>}
      <span className="vitrine-price field-tabular">{priceLabel(offer)}</span>
    </span>
  </a>;
}

export function OfferList({slug,offers}:{slug:string;offers:Offer[]}) {
  if (!offers.length) return null;
  const categories=Array.from(new Set(offers.map(offer=>offer.category)));
  return <section className="field-card field-stack" aria-label="Offres du commerce">
    <h2>{offers.length>FEATURED?'Offres phares':'Nos offres'}</h2>
    <div className="vitrine-featured">{offers.slice(0,FEATURED).map(offer=><OfferCard key={offer.id} slug={slug} offer={offer} featured/>)}</div>
    {offers.length>FEATURED&&<div className="field-stack">
      <h2>Toutes les offres</h2>
      {categories.map(category=><div className="field-stack-tight" key={category}>
        {categories.length>1&&<h3>{category||'Autres'}</h3>}
        <div className="vitrine-list">{offers.filter(offer=>offer.category===category).map(offer=><OfferCard key={offer.id} slug={slug} offer={offer}/>)}</div>
      </div>)}
    </div>}
  </section>;
}

export function OfferFacts({item}:{item:Offer|OrderView}) {
  return <>
    <dl className="field-grid field-metrics">
      <div><dt>Prix</dt><dd>{priceLabel(item)}</dd></div>
      {item.duration_minutes&&<div><dt>Durée</dt><dd>{item.duration_minutes} min</dd></div>}
      {item.lead_time&&<div><dt>Délai</dt><dd>{item.lead_time}</dd></div>}
      <div><dt>Type</dt><dd>{offerKinds[item.kind]}</dd></div>
    </dl>
    {item.conditions&&<div className="vitrine-conditions"><strong>Conditions</strong><p>{item.conditions}</p></div>}
  </>;
}
