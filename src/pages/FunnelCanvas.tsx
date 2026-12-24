import { useUILanguage, translateText, localizeNode } from '../i18n/display';
import {OrderedElementParts,canReorderElement,reorderElement} from './element-reordering';
import {findSection} from './funnel-tree';
import {CanvasPartToolbar} from './CanvasPartToolbar';
import {EditableElementPart} from './EditableElementPart';
import React from 'react';
import { columnCount, columnGrid, deviceElement, elementLabel, elementHidden, elementStyle, textStyle } from './element-properties';
import { useState } from 'react';
import { ArrowDown, ArrowUp, Copy, GripVertical, Settings, Trash2 } from 'lucide-react';
import { SectionPreview } from './BuilderWorkspace';
import { isColorDarkHex } from './TemplateBlocks';
import type { BuilderPage, BuilderSection } from './BuilderWorkspace';
import type { DropTarget } from './funnel-tree';
type Props={page:BuilderPage;selected:string|null;device:string;isDark?:boolean;hasDraggingBlock?:boolean;select:(id:string)=>void;drop:(event:React.DragEvent,target:DropTarget)=>void;duplicate:(id:string)=>void;remove:(id:string)=>void;move:(id:string,target:DropTarget)=>void;content:(id:string,key:string,value:string)=>void;settings:(id:string)=>void};
export const FunnelCanvas = React.memo(function FunnelCanvas({page,selected,device,isDark:_isDark=false,hasDraggingBlock=false,select,drop,duplicate,remove,move,content,settings}:Props){
  useUILanguage();
 const [moving,setMoving]=useState(false);
 // A hover changes only the insertion marker. Do not reconcile the page for each target.
 const zones = React.useRef(new Map<string, HTMLDivElement>());
 const marker = React.useRef<HTMLDivElement | undefined>(undefined);
 const setActive = (key: string) => {
   const next = zones.current.get(key);
   if (next === marker.current) return;
   marker.current?.classList.remove('active');
   next?.classList.add('active');
   marker.current = next;
 };
 React.useEffect(() => {
   if (!moving) return;
   const clear = () => { setActive(''); setMoving(false); };
   window.addEventListener('dragend', clear);
   window.addEventListener('drop', clear);
   return () => {
     window.removeEventListener('dragend', clear);
     window.removeEventListener('drop', clear);
   };
 }, [moving]);
 const selectedItem=findSection(page.sections,selected);
 const accepts=(event:React.DragEvent)=>hasDraggingBlock || ['text/gos-block','text/gos-section','text/plain'].some(type=>event.dataTransfer.types.includes(type));
 const zone=(target:DropTarget,key:string,empty=false)=><div key={'zone-'+key} ref={node => { if (node) zones.current.set(key, node); else zones.current.delete(key); }} className={'fn-drop-zone '+(empty?'empty':'')} data-drop-before={target.beforeId??'end'} data-drop-parent={target.parentId??'root'} data-drop-column={target.column??''} aria-label={translateText(empty?'Drop an element into this column':'Insert an element here')} onDragOver={event=>{if(!accepts(event))return;event.preventDefault();event.stopPropagation();event.dataTransfer.dropEffect=event.dataTransfer.types.includes('text/gos-section')?'move':'copy';setActive(key);setMoving(true);}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setActive('');}} onDrop={event=>{if(!accepts(event))return;event.preventDefault();event.stopPropagation();drop(event,target);setActive('');setMoving(false);}}><span>{localizeNode(empty?'Drop element here':'Insert here')}</span></div>;
 const canvasDark = Boolean(page.backgroundColor && isColorDarkHex(page.backgroundColor));
 const render=(items:BuilderSection[],parentId?:string,column?:number):React.ReactNode=>items.map((source,index)=>{
 const item=deviceElement(source,device);
 const label=elementLabel(item);
 const target={parentId,column,beforeId:item.id},isSelected=selected===item.id;
 const hidden=elementHidden(item,device);
 const hasTemplateLayout = Boolean(item.content.templateLayout);
 const hasFormShowcase = Boolean(item.content.formLayout);
 const isFullBleedHtml = item.type === 'HTML/Liquid' && item.content.fullBleed === 'true';
 const isWhiteBg = !item.styles.backgroundColor || ['#ffffff', '#fff', 'white', 'rgb(255, 255, 255)', 'rgb(255,255,255)'].includes(item.styles.backgroundColor.trim().toLowerCase());
 const sectionDark = Boolean(item.styles.backgroundColor && isColorDarkHex(item.styles.backgroundColor)) || (isWhiteBg && canvasDark);
 const sectionBg = hasFormShowcase ? 'transparent' : (!isWhiteBg ? item.styles.backgroundColor : (canvasDark ? 'transparent' : (item.styles.backgroundColor || '#ffffff')));
 return <div key={item.id} className="fn-canvas-node">{localizeNode(zone(target,item.id))}<section tabIndex={0} aria-label={translateText(label+' element')} data-section-id={item.id} data-element-type={item.type} data-section-dark={sectionDark ? 'true' : 'false'} id={item.content.trackingId || undefined} data-tracking-id={item.content.trackingId || undefined} className={'fb-canvas-section fn-editable-section '+(item.type==='Hero'&&!hasTemplateLayout?'fb-hero-section ':'')+(hasTemplateLayout?'has-template-layout ':'')+(hasFormShowcase?'has-form-showcase ':'')+(isFullBleedHtml?'has-full-bleed-html ':'')+(isSelected?'selected':'')+' anim-'+item.styles.animation.toLowerCase()+' '+(item.content.htmlClass||'')} style={{backgroundColor:sectionBg,padding:hasTemplateLayout||hasFormShowcase||isFullBleedHtml?'0px':item.styles.padding+'px 22px',textAlign:item.styles.textAlign.toLowerCase() as React.CSSProperties['textAlign'],fontFamily:item.styles.typography==='Brand heading'?'var(--fb-heading-font)':undefined,minHeight:item.content.sectionHeight==='Screen Height'?'100vh':undefined,maxWidth:item.content.contentWidth==='Boxed'?'1100px':undefined,marginInline:item.content.contentWidth==='Boxed'?'auto':undefined,backgroundImage:!hasTemplateLayout&&!hasFormShowcase&&item.type!=='Image'&&item.type!=='Hero'&&item.content.src?'url('+item.content.src+')':undefined,backgroundSize:'cover',...elementStyle(item,device),display:hidden?'none':undefined}} onClick={event=>{event.stopPropagation();select(item.type==='Hero'&&!hasTemplateLayout&&event.target===event.currentTarget?item.id+'::src':item.id);}} onFocus={event=>{if(event.target===event.currentTarget)select(item.id);}} onDragOver={event=>{if(!accepts(event))return;event.preventDefault();event.stopPropagation();
   const rect = event.currentTarget.getBoundingClientRect();
   const frame = event.currentTarget.closest<HTMLElement>('.fb-site-frame');
   const bounds = frame?.getBoundingClientRect();
   if (frame && bounds) {
     if (event.clientY < bounds.top + 45) frame.scrollTop -= 12;
     else if (event.clientY > bounds.bottom - 45) frame.scrollTop += 12;
   }
   setMoving(true);
   setActive(event.clientY < rect.top + rect.height / 2
     ? item.id : items[index + 1]?.id ?? (parentId ? parentId + '-col-' + column : 'root-end'));
 }} onDrop={event=>{if(!accepts(event))return;event.preventDefault();event.stopPropagation();const rect=event.currentTarget.getBoundingClientRect();drop(event,event.clientY<rect.top+rect.height/2?target:{parentId,column,beforeId:items[index+1]?.id});setActive('');setMoving(false);}}>
 <div className="fn-element-actions" aria-label={translateText(label+' quick actions')} onMouseDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()}>
 <button type="button" draggable aria-label={translateText('Move '+label+' element')} title={translateText("Drag to move")} onDragStart={event=>{event.stopPropagation();event.dataTransfer.setData('text/gos-section',item.id);event.dataTransfer.effectAllowed='move';setMoving(true);}} onDragEnd={()=>{setMoving(false);setActive('');}}><GripVertical size={13}/><span title={translateText(label)}>{localizeNode(label)}</span></button>
 <button type="button" aria-label={translateText('Move '+label+' up')} disabled={!index} onClick={event=>{event.stopPropagation();move(item.id,{parentId,column,beforeId:items[index-1]?.id});}}><ArrowUp size={12}/></button><button type="button" aria-label={translateText('Move '+label+' down')} disabled={index===items.length-1} onClick={event=>{event.stopPropagation();move(item.id,{parentId,column,beforeId:items[index+2]?.id});}}><ArrowDown size={12}/></button>
 <button type="button" aria-label={translateText('Duplicate '+label)} onClick={event=>{event.stopPropagation();duplicate(item.id);}}><Copy size={13}/></button><button type="button" aria-label={translateText('Settings for '+label)} onClick={event=>{event.stopPropagation();settings(item.id);}}><Settings size={13}/></button><button type="button" aria-label={translateText('Delete '+label)} onClick={event=>{event.stopPropagation();remove(item.id);}}><Trash2 size={13}/></button></div>
 {(item.type==='Columns'||item.type==='Section')?<><div className="fn-column-layout" style={{gridTemplateColumns:columnGrid(item),gap:item.content.gap+'px'}}>{localizeNode(Array.from({length:columnCount(item)},(_,col)=><div className="fn-column" key={col} aria-label={translateText('Column '+(col+1))}>{localizeNode(render(item.children?.[col]??[],item.id,col))}{localizeNode(zone({parentId:item.id,column:col},item.id+'-col-'+col,!(item.children?.[col]?.length)))}</div>))}</div></>
 :item.type==='Hero'&&!hasTemplateLayout?<>{item.content.hideImage!=='true'&&(item.content.src || page.featuredImage)&&<EditableElementPart device={device} item={item} part="src" tag="img" className="fb-hero-image" src={item.content.src || page.featuredImage} alt={translateText("")}/>}<span className="fb-hero-overlay"/><button className="pf-select-hero-image" aria-label={translateText("Select Hero image")} onClick={event=>{event.stopPropagation();select(item.id+'::src');}}>{translateText("Image")}</button><OrderedElementParts item={item}><div className="fb-hero-copy"><small>{translateText("HERO SECTION")}</small><EditableElementPart device={device} item={item} part="title" tag="h1" contentEditable suppressContentEditableWarning aria-label={translateText("Inline heading")} onBlur={event=>content(item.id,'title',event.currentTarget.textContent??'')}>{item.content.title}</EditableElementPart><EditableElementPart device={device} item={item} part="body" tag="p" contentEditable suppressContentEditableWarning aria-label={translateText("Inline paragraph")} onBlur={event=>content(item.id,'body',event.currentTarget.textContent??'')}>{item.content.body}</EditableElementPart>{item.content.button&&<EditableElementPart device={device} item={item} part="button" tag="button" className="fb-site-primary">{item.content.button}</EditableElementPart>}</div></OrderedElementParts></>
 :['Heading','Text','Paragraph'].includes(item.type)&&!hasTemplateLayout?<div className="fn-inline-copy">{item.type==='Heading'||item.content.headingTag?.startsWith('H')?<HeadingTag style={textStyle(item,device)} tag={item.content.headingTag} contentEditable suppressContentEditableWarning aria-label={translateText("Inline heading")} onBlur={event=>content(item.id,'title',event.currentTarget.textContent??'')}>{item.content.title||'Write your heading'}</HeadingTag>:null}{(item.content.body||item.type!=='Heading')&&<p style={textStyle(item,device)} contentEditable suppressContentEditableWarning aria-label={translateText("Inline paragraph")} onBlur={event=>content(item.id,'body',event.currentTarget.textContent??'')}>{item.content.body||'Write your text'}</p>}</div>
 :<CanvasPreview {...source} previewDevice={device} sectionDark={sectionDark} selectItem={select} inspectItem={settings}/>}
 {localizeNode(item.styles.customCss&&<style>{'[data-section-id="'+item.id+'"]{'+item.styles.customCss+'}'}</style>)}
 </section></div>;
 });
 return <div className={'fn-focused-canvas '+(page.staticPageKind?'static-builder-document ':'')+(moving?'dragging ':'')+(canvasDark?'dark':'')} data-page-id={page.id} onDragEnd={()=>{setMoving(false);setActive('');}}>{localizeNode(render(page.sections))}{localizeNode(zone({},'root-end',!page.sections.length))}<CanvasPartToolbar revision={page.sections} canUp={canReorderElement(page.sections,selected,-1)} canDown={canReorderElement(page.sections,selected,1)} reorder={(id,step)=>{const next=reorderElement(page.sections,id,step);const parentId=id.split('::')[0];const parent=findSection(next,parentId);if(parent)content(parentId,'partOrder',parent.content.partOrder||'[]');}} label={selectedItem?elementLabel(selectedItem):undefined} selected={selected} duplicate={duplicate} remove={remove} settings={settings}/></div>;
});

// Pass the original section properties separately. Edits copy section wrappers, while
// untouched content and styles retain their references. Device overrides run inside SectionPreview.
const CanvasPreview = React.memo(function CanvasPreview({
  previewDevice, sectionDark, selectItem, inspectItem, ...item
}: BuilderSection & {
  previewDevice: string;
  sectionDark: boolean;
  selectItem: Props['select'];
  inspectItem: Props['settings'];
}) {
  return <SectionPreview editorMode device={previewDevice} item={item} isDark={sectionDark}
    onAction={() => selectItem(item.id)} onImagePick={() => inspectItem(item.id)}
    onImageDrop={event => { event.preventDefault(); event.stopPropagation(); }} onNotify={() => {}} />;
});

function HeadingTag({tag, ...props}: React.HTMLAttributes<HTMLHeadingElement> & {tag?:string}) { return React.createElement(/^H[1-6]$/.test(tag ?? '') ? tag!.toLowerCase() : 'h2', props); }
