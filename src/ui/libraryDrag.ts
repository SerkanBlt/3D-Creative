import {readRef} from '../library/sources';

export const libraryDragType='application/x-frexi-library';
export function readLibraryDrag(data:DataTransfer){
  try{return readRef(JSON.parse(data.getData(libraryDragType)));}catch{return undefined;}
}
