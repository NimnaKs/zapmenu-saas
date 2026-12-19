import { readSheet } from 'read-excel-file/browser';
window.readMenuXlsx = file => readSheet(file, 1);
