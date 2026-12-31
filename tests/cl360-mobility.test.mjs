import test from 'node:test';
import assert from 'node:assert/strict';
import {mobilitySummary, assessMobility, routeSuggestions, mobilityQuestion} from '../assets/cl360-mobility.mjs';
const today='2027-01-04', dates={verified_on:'2026-12-31',valid_until:'2027-01-31'};
const days=['mon','tue','wed','thu'], service=days.map(day=>({day,arrival_compatible:true,return_compatible:true}));
const profile={transport:'yes',own_transport:false,...dates,zones:['Colonia QA'],shift_days:days,routes:[{id:'qa-1',name:'Ruta QA',...dates,zones:['Colonia QA'],stops:[{id:'stop-1',service}]}]};
const selected={method:'company',route_id:'qa-1',stop_id:'stop-1',accessible:true};
test('all days, return and access verified',()=>assert.deepEqual(assessMobility(profile,selected,today),{status:'confirmed',reason:'Parada accesible y servicio de ida y regreso verificado.',screening:'si',route_id:'qa-1',stop_id:'stop-1'}));
test('Thursday missing, unavailable return, inaccessible stop, impossible arbitrary route only review',()=>{
 for(const change of [{...profile,routes:[{...profile.routes[0],stops:[{id:'stop-1',service:service.slice(0,3)}]}]},{...profile,routes:[{...profile.routes[0],stops:[{id:'stop-1',service:service.map(s=>({...s,return_compatible:false}))}]}]}])assert.equal(assessMobility(change,selected,today).screening,'revisar');
 for(const choice of [{...selected,accessible:false},{...selected,route_id:'fake'},{...selected,stop_id:'fake'}, {method:'unknown'}])assert.equal(assessMobility(profile,choice,today).screening,'revisar');
});
test('stale or invalid record does not expose zones or confirm mobility',()=>{
 for(const p of [{...profile,valid_until:'2026-12-30'},{...profile,verified_on:'unknown'},null]) {assert.equal(mobilitySummary(p,today).mode,'unknown');assert.deepEqual(routeSuggestions(p,'Colonia QA',today),[]);assert.equal(assessMobility(p,selected,today).screening,'revisar');}
});
test('own transport only when explicitly permitted',()=>{
 const own={method:'own',can_commute:true};
 assert.equal(assessMobility(profile,own,today).screening,'revisar');
 assert.equal(assessMobility({...profile,transport:'no',own_transport:true},own,today).screening,'si');
 assert.equal(assessMobility({...profile,transport:'unknown',own_transport:true},own,today).screening,'si');
 assert.equal(assessMobility({...profile,own_transport:true},{...own,can_commute:false},today).screening,'revisar');
});
test('zone suggestions exact normalized zone, never guessed distance or arbitrary text',()=>{
 assert.deepEqual(routeSuggestions(profile,'  Colónia QA ',today),[{id:'qa-1',name:'Ruta QA'}]);
 assert.deepEqual(routeSuggestions(profile,'otra',today),[]);
 assert.deepEqual(routeSuggestions(profile,'col',today),[]);
});
test('public copy truthful and does not reveal stale coverage',()=>{
 assert.equal(mobilitySummary(null,today).label,'Transporte por confirmar');
 assert.match(mobilityQuestion({zone:'Zona QA',mobility:profile},today),/Colonia QA/);
 assert.match(mobilityQuestion({zone:'Zona QA',mobility:{...profile,transport:'no'}},today),/no cuenta/);
 assert.match(mobilityQuestion({zone:'Zona QA',mobility:{...profile,valid_until:'2026-12-30'}},today),/trasladarte a Zona QA/);
});
test('Thursday and own transport interview policy cannot turn into confirmed qualification',()=>{
 const p={...profile,thursday_review:true,own_transport_review:true,own_transport:null};
 assert.equal(assessMobility(p,selected,today).screening,'revisar');
 assert.equal(assessMobility(p,{method:'own',can_commute:true},today).screening,'revisar');
 assert.match(mobilityQuestion({zone:'QA',mobility:p},today),/jueves se validan en entrevista presencial/);
});
