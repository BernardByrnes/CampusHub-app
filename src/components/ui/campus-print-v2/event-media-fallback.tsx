"use client";

import {useCallback,useState,type ReactNode} from "react";
import {EventMediaView,type EventMedia} from "./event-media";

/** The approved Astra illustration is rendered instead of broken media, never over a valid image. */
export function EventMediaCoverOrIllustration({value,title,illustrated}:{value:EventMedia;title:ReactNode;illustrated:ReactNode}){
  const [failed,setFailed]=useState(false);
  const failure=useCallback(()=>setFailed(true),[]);
  const checkLoaded=useCallback((el:HTMLImageElement|null)=>{if(el?.complete&&!el.naturalWidth)failure()},[failure]);
  if(failed)return <div data-media-fallback="true">{illustrated}</div>;
  return <div className="cp-media-poster" data-media="true"><EventMediaView value={value} mode="cover" imageRef={checkLoaded} onImageError={failure}/><div className="cp-media-title">{title}</div></div>;
}
export function EventMediaDetail({value}:{value:EventMedia}){
  const [failed,setFailed]=useState(false);
  const failure=useCallback(()=>setFailed(true),[]);
  const checkLoaded=useCallback((el:HTMLImageElement|null)=>{if(el?.complete&&!el.naturalWidth)failure()},[failure]);
  if(failed)return <p role="status" className="cp-caption cp-event-image-unavailable">Event image unavailable. Full event details are below.</p>;
  return <EventMediaView value={value} mode="detail" imageRef={checkLoaded} onImageError={failure}/>;
}
