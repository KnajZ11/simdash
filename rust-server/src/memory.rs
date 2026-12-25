//! Чтение именованных разделов общей памяти Windows.
//!
//! Только чтение (`FILE_MAP_READ`): в память игры сервер не пишет. На других
//! ОС `Mapping::open` честно возвращает `None` — сервер работает в демо-режиме.

use std::ffi::c_void;

/// Отображённый раздел. Держит хендл и указатель, освобождает в `Drop`.
pub struct Mapping {
    handle: *mut c_void,
    ptr: *const u8,
    len: usize,
}

// Раздел создаётся и читается только в одном потоке монитора; передача типа
// нужна лишь для хранения в структуре состояния.
unsafe impl Send for Mapping {}

impl Mapping {
    pub fn open(name: &str) -> Option<Self> {
        imp::open(name)
    }

    pub fn data(&self) -> &[u8] {
        // SAFETY: `ptr` указывает на отображённый раздел длиной `len`, который
        // жив, пока жив `self` и остаётся только для чтения.
        unsafe { std::slice::from_raw_parts(self.ptr, self.len) }
    }
}

impl Drop for Mapping {
    fn drop(&mut self) {
        imp::close(self.handle, self.ptr);
    }
}

#[cfg(windows)]
mod imp {
    use super::*;

    const FILE_MAP_READ: u32 = 0x0004;

    #[repr(C)]
    struct MemoryBasicInformation {
        base_address: *mut c_void,
        allocation_base: *mut c_void,
        allocation_protect: u32,
        partition_id: u16,
        region_size: usize,
        state: u32,
        protect: u32,
        kind: u32,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn OpenFileMappingW(access: u32, inherit: i32, name: *const u16) -> *mut c_void;
        fn MapViewOfFile(
            mapping: *mut c_void,
            access: u32,
            offset_high: u32,
            offset_low: u32,
            bytes: usize,
        ) -> *mut c_void;
        fn UnmapViewOfFile(base: *const c_void) -> i32;
        fn CloseHandle(handle: *mut c_void) -> i32;
        fn VirtualQuery(
            address: *const c_void,
            info: *mut MemoryBasicInformation,
            length: usize,
        ) -> usize;
    }

    pub fn open(name: &str) -> Option<Mapping> {
        if name.is_empty() {
            return None;
        }

        let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
        let handle = unsafe { OpenFileMappingW(FILE_MAP_READ, 0, wide.as_ptr()) };
        if handle.is_null() {
            return None;
        }

        let view = unsafe { MapViewOfFile(handle, FILE_MAP_READ, 0, 0, 0) };
        if view.is_null() {
            unsafe { CloseHandle(handle) };
            return None;
        }

        let mut info: MemoryBasicInformation = unsafe { std::mem::zeroed() };
        let queried = unsafe {
            VirtualQuery(
                view,
                &mut info,
                std::mem::size_of::<MemoryBasicInformation>(),
            )
        };
        let len = if queried >= std::mem::size_of::<MemoryBasicInformation>()
            && info.region_size > 0
        {
            info.region_size
        } else {
            4096
        };

        Some(Mapping {
            handle,
            ptr: view as *const u8,
            len,
        })
    }

    pub fn close(handle: *mut c_void, ptr: *const u8) {
        unsafe {
            UnmapViewOfFile(ptr as *const c_void);
            CloseHandle(handle);
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::*;

    pub fn open(_name: &str) -> Option<Mapping> {
        None
    }

    pub fn close(_handle: *mut c_void, _ptr: *const u8) {}
}
